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
}

export interface DeviceSet {
	set: WorkoutSet;
	/** Whether the server has said that it stored the set. */
	isConfirmed: boolean;
}

export interface DeviceSession {
	session: WorkoutSession;
	/** Whether the server has said that it stored the session. */
	isConfirmed: boolean;
	/** In the order they were done. */
	sets: DeviceSet[];
}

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

	readWorkout = () => this.#read<WorkoutInProgress>('workout-in-progress');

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
	saveSet(set: WorkoutSet, { isConfirmed }: { isConfirmed: boolean }) {
		this.#save(`sets/${set.id}`, { set, isConfirmed });
		announceChange();
	}

	/** Every session on the device, in any order. */
	readSessions(): DeviceSession[] {
		const sets = this.#readAll<DeviceSet>('sets/').sort((a, b) =>
			a.set.completedAt.localeCompare(b.set.completedAt)
		);
		return this.#readAll<Omit<DeviceSession, 'sets'>>('sessions/').map((entry) => ({
			...entry,
			sets: sets.filter(({ set }) => set.sessionId === entry.session.id)
		}));
	}

	readSets = (sessionId: string): DeviceSet[] =>
		this.readSessions().find(({ session }) => session.id === sessionId)?.sets ?? [];

	/** Removes a session that the server has all of. One with a set still to send is left alone. */
	forgetSentSession({ session, isConfirmed, sets }: DeviceSession) {
		if (!isConfirmed || sets.some((set) => !set.isConfirmed)) return;
		for (const { set } of sets) localStorage.removeItem(`${this.#prefix}sets/${set.id}`);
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
