// The only code that touches the device's storage for workouts (see docs/adr). Everything is kept per
// account, so what one person did is never shown to, or sent as, another person who signs in here.
//
// localStorage is written before `setItem` returns, so a set is on the device before anything is
// sent, and what's typed is there even if the page reloads at once.

import type { WorkoutSession, WorkoutSet } from '#lib/history/index.ts';
import type { Setup } from '#lib/setup/index.ts';
import type { TimerKind } from './components/index.ts';

export interface SetupRevision {
	revision: number;
	setup: Setup;
}

/** What's entered for a set that isn't saved yet. A null is a field that's blank or unreadable. */
export interface EnteredSet {
	/** The exercise's place in the workout, from 1. */
	position: number;
	/** Which of the exercise's sets it is, from 1. */
	setNumber: number;
	weightKg: number | null;
	fullReps: number | null;
	partialReps: number | null;
	restPauseReps: number | null;
}

export interface WorkoutInProgress {
	session: WorkoutSession;
	/** What the workout started with. It keeps these even if the person's setup changes. */
	setup: Setup;
	revision: number;
	/** The starting weights given, by exercise and equipment. See `startingWeightKey`. */
	startingWeightsKg: Record<string, number>;
	/** A starting weight that's typed but not given yet, as it was typed. */
	typedStartingWeight: { key: string; text: string } | null;
	enteredSet: EnteredSet | null;
	/** When Start was last pressed on each kind of timer, as from `Date.now()`. */
	timerStartPressedAt: Partial<Record<TimerKind, number>>;
	/** The exercises swapped in for this workout only, by their place in it, from 1. */
	swappedInExerciseIds: Record<number, string>;
	/** The equipment the person picked for an exercise, by exercise ID. */
	pickedEquipmentIds: Record<string, string>;
}

export interface DeviceSet {
	set: WorkoutSet;
	/** Whether the server has said that it stored the set, or its removal if it was undone. */
	isConfirmed: boolean;
}

/** A set that was undone. The server may have it, so it's told about the removal. */
export interface UndoneSet extends DeviceSet {
	/** The edit that removes it. The ID stays the same however often it's sent. */
	removal: { id: string; editedAt: string };
}

export interface DeviceSession {
	session: WorkoutSession;
	/** Whether the server has said that it stored the session. */
	isConfirmed: boolean;
	/** In the order they were done, without those undone. */
	sets: DeviceSet[];
	undoneSets: UndoneSet[];
}

export const isUndone = (entry: DeviceSet | UndoneSet): entry is UndoneSet => 'removal' in entry;

/** One started before exercises could be swapped doesn't have the last two fields. */
type StoredWorkout = Omit<WorkoutInProgress, 'swappedInExerciseIds' | 'pickedEquipmentIds'> &
	Partial<WorkoutInProgress>;

const listeners = new Set<() => void>();

/** One account's workouts on this device. Anything that saves throws if the device can't save it. */
export class WorkoutStorage {
	readonly accountId: number;
	readonly #prefix: string;

	constructor(accountId: number) {
		this.accountId = accountId;
		this.#prefix = `ironaut-workouts/${accountId}/`;
	}

	readLastWorkingSetup = () => this.#read<SetupRevision>('last-working-setup');

	saveLastWorkingSetup(lastWorking: SetupRevision) {
		this.#save('last-working-setup', lastWorking);
	}

	readWorkout(): WorkoutInProgress | undefined {
		const stored = this.#read<StoredWorkout>('workout-in-progress');
		return stored && { swappedInExerciseIds: {}, pickedEquipmentIds: {}, ...stored };
	}

	saveWorkout(workout: WorkoutInProgress) {
		this.#save('workout-in-progress', workout);
	}

	/** Its session and sets stay, whether or not they've been sent. */
	endWorkout() {
		localStorage.removeItem(`${this.#prefix}workout-in-progress`);
	}

	saveSession(session: WorkoutSession, { isConfirmed }: { isConfirmed: boolean }) {
		this.#save(`sessions/${session.id}`, { session, isConfirmed });
		announceChange();
	}

	/** Each set has its own entry, so two open tabs can't overwrite each other's sets. */
	saveSet(set: WorkoutSet) {
		this.#save(`sets/${set.id}`, { set, isConfirmed: false });
		announceChange();
	}

	/**
	 * Marks the set as undone. It isn't deleted, even if it's not confirmed, because it may have reached
	 * the server or be on its way there. It goes with its session, because until then an open page can
	 * have history that still has it.
	 */
	undoSet(set: WorkoutSet, undoneAt: Date) {
		const removal = { id: crypto.randomUUID(), editedAt: undoneAt.toISOString() };
		this.#save(`sets/${set.id}`, { set, isConfirmed: false, removal });
		announceChange();
	}

	/** Marks what was sent as stored on the server, unless the set was undone while it was sending. */
	confirmSent(sent: DeviceSet | UndoneSet) {
		const name = `sets/${sent.set.id}`;
		const current = this.#read<DeviceSet | UndoneSet>(name);
		if (!current || isUndone(current) !== isUndone(sent)) return;
		this.#save(name, { ...current, isConfirmed: true });
		announceChange();
	}

	/** Every session on the device, in any order. */
	readSessions(): DeviceSession[] {
		const allSets = this.#readAll<DeviceSet | UndoneSet>('sets/').sort((a, b) =>
			a.set.completedAt.localeCompare(b.set.completedAt)
		);
		return this.#readAll<Pick<DeviceSession, 'session' | 'isConfirmed'>>('sessions/').map(
			(entry) => {
				const itsSets = allSets.filter(({ set }) => set.sessionId === entry.session.id);
				return {
					...entry,
					sets: itsSets.filter((set) => !isUndone(set)),
					undoneSets: itsSets.filter(isUndone)
				};
			}
		);
	}

	readSets = (sessionId: string): DeviceSet[] =>
		this.readSessions().find(({ session }) => session.id === sessionId)?.sets ?? [];

	/** Removes a session that the server has all of. One with anything still to send is left alone. */
	forgetSentSession({ session, isConfirmed, sets, undoneSets }: DeviceSession) {
		const allSets = [...sets, ...undoneSets];
		if (!isConfirmed || allSets.some((set) => !set.isConfirmed)) return;
		for (const { set } of allSets) localStorage.removeItem(`${this.#prefix}sets/${set.id}`);
		localStorage.removeItem(`${this.#prefix}sessions/${session.id}`);
	}

	#save(name: string, value: unknown) {
		localStorage.setItem(this.#prefix + name, JSON.stringify(value));
	}

	#read<T>(name: string): T | undefined {
		return readJson<T>(this.#prefix + name);
	}

	#readAll<T>(folder: string): T[] {
		return storedKeys()
			.filter((key) => key.startsWith(this.#prefix + folder))
			.flatMap((key) => readJson<T>(key) ?? []);
	}
}

/**
 * Calls the listener when a session or set is saved in this tab, and when anything about workouts
 * changes in another. Returns a function that stops it.
 */
export function onWorkoutStorageChange(listener: () => void): () => void {
	const onOtherTab = ({ key }: StorageEvent) => {
		// A null key means that everything was cleared.
		if (key === null || key.startsWith('ironaut-workouts/')) listener();
	};
	listeners.add(listener);
	addEventListener('storage', onOtherTab);
	return () => {
		listeners.delete(listener);
		removeEventListener('storage', onOtherTab);
	};
}

function announceChange() {
	for (const listener of listeners) listener();
}

/** Undefined when it's missing or unreadable, or the browser blocks storage. */
function readJson<T>(key: string): T | undefined {
	try {
		const text = localStorage.getItem(key);
		return text === null ? undefined : (JSON.parse(text) as T);
	} catch {
		return undefined;
	}
}

function storedKeys(): string[] {
	try {
		return Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)!);
	} catch {
		return [];
	}
}
