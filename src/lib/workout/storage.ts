// The only code that keeps workouts on the device (see docs/adr). Everything is kept per account, so
// what one person did is never shown to, or sent as, another person who signs in here.
//
// It's in two IndexedDB databases. Private data is in `src/lib/offline/store.ts`, and goes when the
// person signs out. Changes to sets that the server hasn't confirmed are in `src/lib/offline/queue.ts`,
// and stay. `src/lib/offline/send.ts` sends them.
//
// Pages read and change a copy in memory, which `loadWorkouts` fills before the app starts, so none of
// them has to wait. IndexedDB finishes writing later, so a new set or change goes to localStorage first,
// which is written before `setItem` returns. It's moved from there to the queue straight away, or the next
// time the app opens if the page closes first. A change to the workout in progress does the same, and is
// put back only into that same workout. Starting or ending a workout can't be, so a page waits for
// `savedOrWaitingForServer` before it opens a new workout or leaves one that was finished or cancelled:
// offline, that can load a full page, which loses what's only in memory.

import { askWho } from '#lib/offline/ask-who.ts';
import { announceDeviceChange, onDeviceChange } from '#lib/offline/changes.ts';
import {
	isAfterClear,
	isConfirmedSetCleared,
	isSessionCleared,
	isUnsentSetCleared
} from '#lib/offline/cleared.ts';
import { SAVED_DATA_FORMAT } from '#lib/offline/format.ts';
import {
	changeIdOf,
	clearRefusal,
	discardRefused,
	keepUnsentSet,
	markRefused,
	readUnsentSets,
	removeClearedSets,
	removeSentSet,
	startSending,
	withChange,
	withRefusal,
	type SetChange,
	type SetRemoval,
	type UnsentSet
} from '#lib/offline/queue.ts';
import {
	nobody,
	readEntries,
	readOwner,
	readPrivateData,
	readPrivateEntry,
	updateOwner,
	writePrivateData,
	type Owner
} from '#lib/offline/store.ts';
import type { WorkoutSession, WorkoutSet } from '#lib/history/index.ts';
import type { ExerciseInDay, Setup } from '#lib/setup/index.ts';
import type { WorkoutData } from './active-workout.svelte.ts';
import type { TimerKind } from './components/index.ts';
import type { WorkoutOffer } from './offer.ts';

export interface SetupRevision {
	revision: number;
	setup: Setup;
}

/**
 * The copy of the server's data that workouts are done from without a connection. Its setup is the
 * last working one, which is kept separately.
 */
export interface SavedData extends WorkoutData {
	changeIdsConfirmedBefore: readonly string[];
	/** The revision that came with this, if it's broken and an earlier one has to be used. */
	brokenSetupRevision: number | null;
}

/** The fields of a set that people fill in. A null is a field that's blank or unreadable. */
export interface SetValues {
	weightKg: number | null;
	fullReps: number | null;
	partialReps: number | null;
	restPauseReps: number | null;
}

/** What's entered for a set that isn't saved yet. */
export interface EnteredSet extends SetValues {
	/** The exercise's place in the workout, from 1. */
	position: number;
	/** Which of the exercise's sets it is, from 1. */
	setNumber: number;
}

export type SetType = 'warmup' | 'working' | 'toFailure';

/** One set of a workout that can be done in any order. Whether it's done comes from the saved sets. */
export interface PlannedSet {
	/** The ID that its saved set has once it's done, so the two can't lose each other. */
	id: string;
	/** Once it's done, the saved set says what type it is. */
	type: SetType;
	/** Which step of the setup's warm-up it is, from 0. Its weight and reps come from that. */
	warmupStep?: number;
	/** Only the fields that were filled in. The others follow the target. */
	entered?: Partial<SetValues>;
	/** Set if it was done and then undone. The server may have its ID, and ignores a new set with it. */
	undoneAt?: string;
	/** The equipment that an undone set was done on, in case another has been picked since. */
	equipmentId?: string;
}

/**
 * One exercise of a workout that can be done in any order. Its place and exercise together are unique
 * in the workout. After a swap, the sets already done stay in an exercise of their own, in the same place.
 */
export interface PlannedExercise {
	/** Its planned place in the workout, from 1. It never changes, because the rules compare places. */
	position: number;
	/** The exercise ID. */
	exercise: string;
	/** The entry that its rep range, rules and warm-up come from. After a swap, it's the replaced one's. */
	programmed: ExerciseInDay;
	/** What the person picked, if they did. */
	equipmentId?: string;
	sets: PlannedSet[];
}

/** A rest that was started, and hasn't been skipped or dismissed. It may be over. */
export interface Rest {
	/** As from `Date.now()`, so the time left can be worked out after a reload. */
	startedAt: number;
	lengthSeconds: number;
	/** The set whose tick started it. Left out for a rest started by hand. */
	afterSetId?: string;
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
	/**
	 * Only in a workout whose sets can be done in any order, which `OpenWorkout` reads and changes. It
	 * uses `startingWeightsKg` above, but not the typed starting weight, entered set, swaps or picked
	 * equipment.
	 */
	exercises?: readonly PlannedExercise[];
	/** The last place that's been given to one of `exercises`, even if that one was removed. */
	highestPositionUsed?: number;
	/** In a workout with `exercises`, what's typed for starting weights, keyed as `startingWeightsKg`. */
	typedStartingWeights?: Record<string, string>;
	/** In a workout with `exercises`, the last rest. */
	rest?: Rest;
}

export interface DeviceSet {
	set: WorkoutSet;
	/** The latest change made to it on this device, if the server may have had it before that. */
	edit?: SetChange;
	/** Whether the server has said that it stored the set as it is here, or its removal. */
	isConfirmed: boolean;
	/** When the server said so, to the second, by the server's clock. */
	confirmedAt?: string;
	/** Why the server refused it. */
	refusal?: string;
}

/** A set that was removed. The server may have it, so it's told about the removal. */
export interface UndoneSet extends DeviceSet {
	removal: SetRemoval;
}

/** What the server answered when it stored something. */
export interface StoredReply {
	/** The set as the server has it now. A later change from another device can have won. */
	set: WorkoutSet;
	isRemoved: boolean;
	/** By the server's clock, to the second. Undefined if the reply didn't say. */
	confirmedAt?: string;
}

export interface DeviceSession {
	session: WorkoutSession;
	/** Whether the server has said that it stored the session. */
	isConfirmed: boolean;
	/** In the order they were done, without those undone. */
	sets: DeviceSet[];
	undoneSets: UndoneSet[];
}

export const isUndone = (entry: object): entry is Pick<UndoneSet, 'removal'> => 'removal' in entry;

/** One started before exercises could be swapped doesn't have the last two fields. */
type StoredWorkout = Omit<WorkoutInProgress, 'swappedInExerciseIds' | 'pickedEquipmentIds'> &
	Partial<WorkoutInProgress>;

/** A set that the server has confirmed, with the last change that was sent. */
type ConfirmedSet = Omit<DeviceSet, 'isConfirmed' | 'refusal'> & { removal?: SetRemoval };

/** One account's workouts, as they are in memory. */
interface AccountWorkouts {
	lastWorkingSetup?: SetupRevision;
	workout?: WorkoutInProgress;
	savedData?: SavedData;
	/** When they last deleted all their workouts, as far as this device has heard. */
	workoutsClearedAt?: string;
	sessions: Map<string, { session: WorkoutSession; isConfirmed: boolean }>;
	confirmedSets: Map<string, ConfirmedSet>;
	waitingSets: Map<string, UnsentSet>;
	offers: Map<string, WorkoutOffer>;
}

/** Something to save for one account. */
interface AccountSave {
	account: string;
	/** Whose device it was when the change was made. */
	owner: Owner;
	/** Whose device it was found to be later, if it wasn't this account's then. */
	ownerFoundLater?: Owner;
	save: (to: AccountSave) => Promise<SaveOutcome>;
}

/** A change that's in memory, and is being saved. */
interface PendingChange extends AccountSave {
	applyTo: (workouts: AccountWorkouts) => void;
	/** Set if it's also in localStorage until it's saved. See `changeIdOf`. */
	localChangeId?: string;
}

/**
 * `refused` means the device isn't this account's any more. `unknown` means it isn't known whose it is
 * until the server says.
 */
type SaveOutcome = 'saved' | 'refused' | 'unknown';

/** How long to wait before asking again whose device it is, in milliseconds. */
const ASK_AGAIN_AFTER_MS = 5000;

/** The keys of private data. Each session and set has its own, so tabs don't overwrite each other. */
const KEYS = {
	lastWorkingSetup: 'last-working-setup',
	workout: 'workout-in-progress',
	savedData: 'saved-data',
	workoutsClearedAt: 'workouts-cleared-at',
	session: (id: string) => `sessions/${id}`,
	confirmedSet: (id: string) => `sets/${id}`,
	offer: (id: string) => `offers/${id}`
};

/** What an earlier version kept in place of `savedData`. */
const OLD_WORKOUT_DATA_KEY = 'workout-data';

const LOCAL_PREFIX = 'ironaut-workouts/';
const accountOfKey = (key: string) => key.split('/')[1];
const localSetKey = (account: string, setId: string) => `${LOCAL_PREFIX}${account}/sets/${setId}`;
/** Not `KEYS.workout`, which is where an earlier version kept the workout in progress. */
const unsavedWorkoutKey = (account: string) => `${LOCAL_PREFIX}${account}/unsaved-workout`;

/** The workout in progress as it was last changed, in localStorage until IndexedDB has it. */
interface UnsavedWorkout {
	/** Tells it from a newer change, which takes its place. */
	changeId: string;
	workout: WorkoutInProgress;
}

/** Tells this page's own announcements from other pages'. */
const PAGE_ID: string = crypto.randomUUID();

const listeners = new Set<() => void>();
let owner = nobody;
let workoutsByAccount = new Map<string, AccountWorkouts>();
/** In the order they were made. */
let pendingChanges: PendingChange[] = [];

/** Work that runs one at a time, in order. */
interface WorkQueue {
	/** Settles once everything added so far has finished. */
	lastWork: Promise<unknown>;
}

const newQueue = (): WorkQueue => ({ lastWork: Promise.resolve() });

interface AccountQueue extends WorkQueue {
	/** Whether the work that's under way can't finish until the server says whose device it is. */
	isWaitingForServer: boolean;
	/** Each is called once, when that's next true. */
	onWaitingForServer: (() => void)[];
}

/** Reads of IndexedDB, and changes to it. Nothing here waits for the server, or it would hold up everyone. */
const deviceQueue = newQueue();
/** Each account's changes, which can wait for the server. Each takes its turn in `deviceQueue` to be saved. */
const accountQueues = new Map<string, AccountQueue>();
let isDatabaseUsable = false;
let isListening = false;

/**
 * Reads this device into memory. Call it before anything uses `WorkoutStorage`. It never throws: a
 * device that blocks storage has no workouts, and can't start one.
 */
export async function loadWorkouts() {
	pendingChanges = [];
	await logFailure(addWork(deviceQueue, readDevice));
	if (!isDatabaseUsable) return;
	moveOutOfLocalStorage();
	if (isListening) return;
	isListening = true;
	onDeviceChange((changedBy) => {
		if (changedBy !== PAGE_ID) void readDeviceAgain();
	});
	// The app doesn't wait for ever, so a page may already be open.
	tellListeners();
}

/** Resolves once every change made so far is saved in IndexedDB, or has been refused. */
export async function workoutsSaved() {
	const lastWorks = () => [deviceQueue, ...accountQueues.values()].map(({ lastWork }) => lastWork);
	let seen: Promise<unknown>[];
	do {
		seen = lastWorks();
		await Promise.all(seen);
	} while (lastWorks().some((lastWork, index) => lastWork !== seen[index]));
}

/**
 * The account whose private data can be shown without asking the server who's signed in. Null if
 * nobody's can, such as after signing out.
 */
export const accountToShowOffline = (): number | null =>
	owner.account === null || owner.isHidden ? null : Number(owner.account);

/** Whose device it is, as far as this page knows. */
export const ownerInMemory = (): Owner => owner;

/** One account's workouts on this device. */
export class WorkoutStorage {
	readonly accountId: number;
	readonly #account: string;

	constructor(accountId: number) {
		this.accountId = accountId;
		this.#account = String(accountId);
	}

	readLastWorkingSetup = () => this.#workouts.lastWorkingSetup;

	saveLastWorkingSetup(lastWorking: SetupRevision) {
		const lastWorkingSetup = copy(lastWorking);
		this.#changePrivateData(
			(workouts) => (workouts.lastWorkingSetup = lastWorkingSetup),
			(store) => putUnlessOlder(store, lastWorkingSetup)
		);
	}

	readWorkout(): WorkoutInProgress | undefined {
		const stored: StoredWorkout | undefined = this.#workouts.workout;
		return stored && { swappedInExerciseIds: {}, pickedEquipmentIds: {}, ...stored };
	}

	/**
	 * Does nothing if the workout has been cleared, which this tab may not have noticed yet. The change
	 * survives the page closing at once, unless localStorage is full or blocked.
	 */
	saveWorkout(changed: WorkoutInProgress) {
		const workout = copy(changed);
		const unsaved: UnsavedWorkout = { changeId: crypto.randomUUID(), workout };
		keepUnsavedWorkout(this.#account, unsaved);
		const isCleared = (clearedAt?: string) => isSessionCleared(workout.session, clearedAt);
		makeChange({
			account: this.#account,
			applyTo: (workouts) => {
				if (!isCleared(workouts.workoutsClearedAt)) workouts.workout = workout;
			},
			save: (to) =>
				saveUnsavedWorkout(to, unsaved, (store) =>
					unlessCleared(store, isCleared, () => store.put(workout, KEYS.workout))
				)
		});
	}

	/**
	 * Resolves once this account's changes so far are saved on the device, or can't be. It doesn't wait for
	 * the server, so it also resolves if they can't be saved until the server says whose device it is.
	 */
	async savedOrWaitingForServer() {
		const queue = queueOf(this.#account);
		if (queue.isWaitingForServer) return;
		const waitingForServer = new Promise<void>((done) => queue.onWaitingForServer.push(done));
		await Promise.race([queue.lastWork, waitingForServer]);
	}

	/**
	 * Its session and sets stay, whether or not they've been sent. An offer to save it to the setup is
	 * kept in the same write, so that the two can't be parted.
	 */
	endWorkout(made?: WorkoutOffer) {
		if (!this.#workouts.workout) return;
		const offer = made && copy(made);
		this.#changePrivateData(
			(workouts) => {
				delete workouts.workout;
				if (offer) keepOffer(workouts, offer);
			},
			(store) => {
				store.delete(KEYS.workout);
				if (offer) putOffer(store, offer);
			}
		);
	}

	/**
	 * Removes every done set of the workout in progress, as `undoSet` does, and then ends it. Throws if
	 * this device can't save that, and then nothing has changed.
	 *
	 * The sets go first. Other tabs read the device after each change, and one that saw the workout ended
	 * with its sets still there would show it as finished.
	 */
	cancelWorkout(cancelledAt: Date) {
		const { workout } = this.#workouts;
		if (!workout) return;
		checkDeviceCanSave();
		const { session } = workout;
		const removals = this.readSets(session.id).map(({ set }) => {
			const removal = { ...this.#newChange(set.id, cancelledAt), leavesOtherSets: false };
			return this.#unsentSet(session, { set, removal });
		});
		keepAllInLocalStorage(removals);
		for (const removed of removals) queueUnsentSet(removed);
		this.endWorkout();
		// Only now, so that nothing in this tab sees the workout without its sets.
		tellListeners();
	}

	/** Offers to save finished workouts to the setup, in any order. */
	readOffers = (): WorkoutOffer[] => [...this.#workouts.offers.values()];

	/** Does nothing if its workout has been cleared, as `saveWorkout` does. */
	saveOffer(changed: WorkoutOffer) {
		const offer = copy(changed);
		this.#changePrivateData(
			(workouts) => keepOffer(workouts, offer),
			(store) => putOffer(store, offer)
		);
	}

	removeOffer(id: string) {
		this.#changePrivateData(
			({ offers }) => offers.delete(id),
			(store) => store.delete(KEYS.offer(id))
		);
	}

	/** Undefined until something has been downloaded, or if another version of the app saved it. */
	readSavedData = () => this.#workouts.savedData;

	/** Undefined if they never have, or if this device hasn't heard. */
	readWorkoutsClearedAt = () => this.#workouts.workoutsClearedAt;

	/**
	 * `time`, unless this device's clock is behind the last clear. Then it's just after the clear and after
	 * everything done here since, so that the server takes it and sets stay in order.
	 */
	laterThanClear(time: Date): Date {
		const { workoutsClearedAt } = this.#workouts;
		if (!workoutsClearedAt || isAfterClear(time.toISOString(), workoutsClearedAt)) return time;
		const timesUsed = this.readSessions().flatMap(({ session, sets }) => [
			session.startedAt,
			...sets.map(({ set }) => set.completedAt)
		]);
		const latest = [workoutsClearedAt, ...timesUsed].reduce((a, b) => (b > a ? b : a));
		return new Date(Date.parse(latest) + 1);
	}

	/**
	 * Replaces the saved data, and the last working setup if there's a new one, together or not at all.
	 * If the person has deleted their workouts, the same step drops what this device has from before then.
	 * It's refused if the device has changed hands since `ownerBefore`, which is from before the server
	 * was asked. Unlike other changes, nothing sees this one until it's saved. Rejects if this device
	 * can't save it.
	 */
	async saveDownload(
		{
			savedData,
			workingSetup,
			workoutsClearedAt
		}: {
			savedData: SavedData;
			workingSetup: SetupRevision | null;
			workoutsClearedAt?: string | null;
		},
		ownerBefore: Owner
	) {
		const download: AccountSave = {
			account: this.#account,
			owner: ownerBefore,
			save: async (to) => {
				const outcome = await savePrivately(to, async (store) => {
					store.put({ format: SAVED_DATA_FORMAT, data: savedData }, KEYS.savedData);
					store.delete(OLD_WORKOUT_DATA_KEY);
					if (workingSetup) putUnlessOlder(store, workingSetup);
					// The server's answer is the one that counts, even if it's earlier than what's here. A backup
					// from before the clear may have been restored.
					if (workoutsClearedAt) await clearPrivately(store, workoutsClearedAt);
					else store.delete(KEYS.workoutsClearedAt);
				});
				if (outcome === 'saved' && workoutsClearedAt) {
					await clearUnsent(to.account, (unsent) => isUnsentSetCleared(unsent, workoutsClearedAt));
				}
				return outcome;
			}
		};
		const outcome = await addAccountWork(this.#account, () => trySaving(download));
		if (outcome !== 'saved') return;
		announceDeviceChange(PAGE_ID);
		await readDeviceAgain();
	}

	/** Throws if this device can't save a workout. */
	saveSession(changed: WorkoutSession, { isConfirmed }: { isConfirmed: boolean }) {
		if (!isConfirmed) checkDeviceCanSave();
		const session = copy(changed);
		const isCleared = (clearedAt?: string) => isSessionCleared(session, clearedAt);
		this.#changePrivateData(
			({ sessions, workoutsClearedAt }) => {
				if (!isCleared(workoutsClearedAt)) sessions.set(session.id, { session, isConfirmed });
			},
			(store) =>
				unlessCleared(store, isCleared, () =>
					store.put({ session, isConfirmed }, KEYS.session(session.id))
				)
		);
		tellListeners();
	}

	/** Throws if this device can't save the set. */
	saveSet(set: WorkoutSet) {
		this.#keepWaiting(this.#sessionOf(set), { set });
	}

	/**
	 * Marks the set as undone. Throws if this device can't save that. The entry stays unless the set was
	 * never sent, because an open page can have history that still has it. It goes with its session.
	 */
	undoSet(set: WorkoutSet, undoneAt: Date) {
		this.removeSet(this.#sessionOf(set), set, undoneAt);
	}

	/** Changes a set to this, or puts back one that was removed. Throws if this device can't save it. */
	editSet(session: WorkoutSession, set: WorkoutSet, editedAt: Date) {
		checkDeviceCanSave();
		this.#keepWaiting(session, { set, edit: this.#newChange(set.id, editedAt) });
	}

	/** Removes a set. Throws if this device can't save that. */
	removeSet(
		session: WorkoutSession,
		set: WorkoutSet,
		removedAt: Date,
		{ leavesOtherSets = false } = {}
	) {
		checkDeviceCanSave();
		const removal = { ...this.#newChange(set.id, removedAt), leavesOtherSets };
		this.#keepWaiting(session, { set, removal });
	}

	/**
	 * Notes that a set is about to be sent. Returns it as it is now, or undefined if there's nothing to
	 * send any more.
	 */
	async startSending(id: string): Promise<UnsentSet | undefined> {
		const sending = await startSending(id);
		const { waitingSets } = this.#workouts;
		const waiting = waitingSets.get(id);
		if (sending && waiting) waitingSets.set(id, { ...waiting, mayBeOnServer: true });
		return sending;
	}

	/**
	 * Marks what was sent as stored on the server, unless it was changed while it was sending. It's
	 * private once it's sent, so if the person has signed out, nothing keeps it.
	 */
	confirmSent(sent: DeviceSet | UndoneSet | UnsentSet, stored?: StoredReply) {
		const { id } = sent.set;
		const sentChangeId = changeIdOf(sent);
		const confirmed = copy(confirmedSet(sent, stored));
		const session = this.readSessions().find((entry) => entry.session.id === sent.set.sessionId);
		const isCleared = (clearedAt?: string) =>
			isConfirmedSetCleared(confirmed, session?.session, clearedAt);
		makeChange({
			account: this.#account,
			applyTo: ({ confirmedSets, waitingSets, workoutsClearedAt }) => {
				const waiting = waitingSets.get(id);
				if (waiting && changeIdOf(waiting) !== sentChangeId) return;
				if (!isCleared(workoutsClearedAt)) confirmedSets.set(id, confirmed);
				waitingSets.delete(id);
			},
			save: async (to) => {
				// Kept in one place before it's removed from the other, in case the page closes between.
				const outcome = await savePrivately(to, (store) =>
					unlessCleared(store, isCleared, () => store.put(confirmed, KEYS.confirmedSet(id)))
				);
				if (outcome === 'unknown') return outcome;
				if (localChangeId(to.account, id) === sentChangeId) {
					localStorage.removeItem(localSetKey(to.account, id));
				}
				await removeSentSet(id, sentChangeId);
				return outcome;
			}
		});
		tellListeners();
	}

	/** Keeps what the server refused, with its reason, until the person decides what to do. */
	refuseSent(sent: UnsentSet, refusal: string) {
		const sentChangeId = changeIdOf(sent);
		this.#changeWaiting(
			sent.id,
			(waiting) => (changeIdOf(waiting) === sentChangeId ? withRefusal(waiting, refusal) : waiting),
			() => markRefused(sent.id, sentChangeId, refusal)
		);
	}

	/**
	 * Drops a workout that the server refused because it's from before they deleted their workouts, with
	 * all its sets, and everything else from before then.
	 */
	dropClearedSession(sessionId: string, workoutsClearedAt: string) {
		this.#dropCleared(workoutsClearedAt, ({ session }) => session.id === sessionId);
	}

	/** As `dropClearedSession`, for a set or change. One made since it was sent stays. */
	dropClearedSet(sent: UnsentSet, workoutsClearedAt: string) {
		const sentChangeId = changeIdOf(sent);
		this.#dropCleared(
			workoutsClearedAt,
			(unsent) => unsent.id === sent.id && changeIdOf(unsent) === sentChangeId
		);
	}

	/** Lets a refused change be sent again. */
	retryRefused(id: string) {
		this.#changeWaiting(
			id,
			(waiting) => ({ ...waiting, refusal: undefined }),
			() => clearRefusal(id)
		);
	}

	/** Drops a refused change for good. If the server has the set, it stays as it is there. */
	discardRefused(id: string) {
		this.#changeWaiting(
			id,
			(waiting) => (waiting.refusal ? undefined : waiting),
			async () => {
				await discardRefused(id);
				// The set as the server last confirmed it, if it did, counts again.
				void readDeviceAgain();
			}
		);
	}

	/** Every session on the device, in any order. */
	readSessions(): DeviceSession[] {
		const { sessions, confirmedSets, waitingSets } = this.#workouts;
		const all = new Map(sessions);
		// After signing out and in again, only the sets that are waiting still have their session. It's
		// sent again, which changes nothing if the server has it (docs/adr/0016).
		for (const { session } of waitingSets.values()) {
			if (!all.has(session.id)) all.set(session.id, { session, isConfirmed: false });
		}
		const allSets: (DeviceSet | UndoneSet)[] = [
			...[...confirmedSets.values()].map((confirmed) => ({ ...confirmed, isConfirmed: true })),
			...[...waitingSets.values()].map(({ set, edit, removal, refusal }) => ({
				set,
				...(edit && { edit }),
				...(removal && { removal }),
				...(refusal && { refusal }),
				isConfirmed: false
			}))
		].sort((a, b) => a.set.completedAt.localeCompare(b.set.completedAt));
		return [...all.values()].map((entry) => {
			const itsSets = allSets.filter(({ set }) => set.sessionId === entry.session.id);
			return {
				...entry,
				sets: itsSets.filter((set) => !isUndone(set)),
				undoneSets: itsSets.filter((set): set is UndoneSet => isUndone(set))
			};
		});
	}

	readSets = (sessionId: string): DeviceSet[] =>
		this.readSessions().find(({ session }) => session.id === sessionId)?.sets ?? [];

	/** The last change to each set that the server has confirmed. See `changeIdOf`. */
	readConfirmedChangeIds = (): string[] =>
		[...this.#workouts.confirmedSets.values()].map(changeIdOf);

	/** How many sets have something still to send. Those refused aren't counted. */
	countWaitingSets = (): number =>
		[...this.#workouts.waitingSets.values()].filter(({ refusal }) => !refusal).length;

	readRefusedSets = (): UnsentSet[] =>
		[...this.#workouts.waitingSets.values()]
			.filter(({ refusal }) => refusal)
			.sort((a, b) => a.set.completedAt.localeCompare(b.set.completedAt));

	/** Removes a session that the server has all of. One with anything still to send is left alone. */
	forgetSentSession({ session, isConfirmed, sets, undoneSets }: DeviceSession) {
		const allSets = [...sets, ...undoneSets];
		if (!isConfirmed || allSets.some((set) => !set.isConfirmed)) return;
		const setIds = allSets.map(({ set }) => set.id);
		this.#changePrivateData(
			({ sessions, confirmedSets }) => {
				sessions.delete(session.id);
				for (const id of setIds) confirmedSets.delete(id);
			},
			(store) => {
				store.delete(KEYS.session(session.id));
				for (const id of setIds) store.delete(KEYS.confirmedSet(id));
			}
		);
	}

	get #workouts(): AccountWorkouts {
		return workoutsByAccount.get(this.#account) ?? noWorkouts();
	}

	#sessionOf({ id, sessionId }: WorkoutSet): WorkoutSession {
		const found = this.readSessions().find(({ session }) => session.id === sessionId);
		if (!found) throw new Error(`The device has no session for the set ${id}`);
		return found.session;
	}

	#dropCleared(workoutsClearedAt: string, isRefused: (unsent: UnsentSet) => boolean) {
		makeChange({
			account: this.#account,
			applyTo: (workouts) => {
				workouts.workoutsClearedAt = workoutsClearedAt;
				for (const [id, unsent] of workouts.waitingSets) {
					if (isRefused(unsent)) workouts.waitingSets.delete(id);
				}
				removeCleared(workouts);
			},
			save: async (to) => {
				const outcome = await savePrivately(to, (store) =>
					clearPrivately(store, workoutsClearedAt)
				);
				if (outcome === 'unknown') return outcome;
				await clearUnsent(
					to.account,
					(unsent) => isRefused(unsent) || isUnsentSetCleared(unsent, workoutsClearedAt)
				);
				return outcome;
			}
		});
		tellListeners();
	}

	/**
	 * Always later than the last clear, and than the last change to the set here, even if the clock is
	 * behind or has gone back since.
	 */
	#newChange(setId: string, madeAt: Date): SetChange {
		const { confirmedSets, waitingSets } = this.#workouts;
		const last = waitingSets.get(setId) ?? confirmedSets.get(setId);
		const lastEditedAt = (last?.removal ?? last?.edit)?.editedAt;
		const earliest = lastEditedAt ? Date.parse(lastEditedAt) + 1 : 0;
		const time = this.laterThanClear(madeAt).getTime();
		const editedAt = new Date(Math.max(time, earliest)).toISOString();
		return { id: crypto.randomUUID(), editedAt };
	}

	#unsentSet(
		session: WorkoutSession,
		changed: Pick<UnsentSet, 'set' | 'edit' | 'removal'>
	): UnsentSet {
		return copy({ ...changed, id: changed.set.id, account: this.#account, session });
	}

	#keepWaiting(session: WorkoutSession, changed: Pick<UnsentSet, 'set' | 'edit' | 'removal'>) {
		const made = this.#unsentSet(session, changed);
		localStorage.setItem(localSetKey(this.#account, made.id), JSON.stringify(made));
		queueUnsentSet(made);
		tellListeners();
	}

	#changeWaiting(
		id: string,
		change: (waiting: UnsentSet) => UnsentSet | undefined,
		save: () => Promise<unknown>
	) {
		makeChange({
			account: this.#account,
			applyTo: ({ waitingSets }) => {
				const waiting = waitingSets.get(id);
				const changed = waiting && change(waiting);
				if (changed) waitingSets.set(id, changed);
				else waitingSets.delete(id);
			},
			save: async () => {
				await save();
				return 'saved';
			}
		});
		tellListeners();
	}

	#changePrivateData(
		applyTo: (workouts: AccountWorkouts) => void,
		write: (store: IDBObjectStore) => unknown
	) {
		const save = (to: AccountSave) => savePrivately(to, write);
		makeChange({ account: this.#account, applyTo, save });
	}
}

/**
 * Calls the listener when a session or set is saved in this tab, and when anything about workouts
 * changes in another. Returns a function that stops it.
 */
export function onWorkoutStorageChange(listener: () => void): () => void {
	listeners.add(listener);
	return () => void listeners.delete(listener);
}

function tellListeners() {
	for (const listener of listeners) listener();
}

const noWorkouts = (): AccountWorkouts => ({
	sessions: new Map(),
	confirmedSets: new Map(),
	waitingSets: new Map(),
	offers: new Map()
});

function workoutsOf(account: string, all = workoutsByAccount): AccountWorkouts {
	const workouts = all.get(account) ?? noWorkouts();
	all.set(account, workouts);
	return workouts;
}

/** A page's own objects can be Svelte's proxies, which IndexedDB can't keep. */
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** Runs `work` after everything that's already in the queue, whether or not that failed. */
function addWork<T>(queue: WorkQueue, work: () => Promise<T>): Promise<T> {
	const done = queue.lastWork.then(work);
	queue.lastWork = done.catch(() => {});
	return done;
}

function queueOf(account: string): AccountQueue {
	const queue = accountQueues.get(account) ?? {
		...newQueue(),
		isWaitingForServer: false,
		onWaitingForServer: []
	};
	accountQueues.set(account, queue);
	return queue;
}

/** As `addWork`, for work that may have to wait for the server. */
function addAccountWork<T>(account: string, work: () => Promise<T>): Promise<T> {
	const queue = queueOf(account);
	return addWork(queue, () => work().finally(() => (queue.isWaitingForServer = false)));
}

function noteWaitingForServer(account: string) {
	const queue = queueOf(account);
	queue.isWaitingForServer = true;
	for (const tell of queue.onWaitingForServer.splice(0)) tell();
}

const logFailure = (work: Promise<unknown>): Promise<unknown> =>
	work.catch((error) => console.error("Couldn't use this device's storage for workouts", error));

/** Changes what's in memory now, and what's on the device as soon as it can. */
function makeChange(made: Omit<PendingChange, 'owner'>) {
	const change = { ...made, owner };
	change.applyTo(workoutsOf(change.account));
	pendingChanges.push(change);
	void logFailure(addAccountWork(change.account, () => settle(change)));
}

async function settle(change: PendingChange) {
	try {
		let outcome = await trySaving(change);
		while (outcome === 'unknown') {
			await new Promise((done) => setTimeout(done, ASK_AGAIN_AFTER_MS));
			outcome = await trySaving(change);
		}
		if (outcome === 'saved') announceDeviceChange(PAGE_ID);
		else void readDeviceAgain();
	} finally {
		pendingChanges = pendingChanges.filter((pending) => pending !== change);
	}
}

/** Asks the server whose device it is if that's needed, without holding up other accounts meanwhile. */
async function trySaving(to: AccountSave): Promise<SaveOutcome> {
	const save = () => addWork(deviceQueue, () => to.save(to));
	const outcome = await save();
	if (outcome !== 'unknown') return outcome;

	to.ownerFoundLater = await findOwner(to.account);
	return to.ownerFoundLater ? save() : 'unknown';
}

/** Saves private data, if the device is still the account's. */
async function savePrivately(
	{ account, owner, ownerFoundLater }: AccountSave,
	write: (store: IDBObjectStore) => unknown
): Promise<SaveOutcome> {
	const expected = owner.account === account ? owner : ownerFoundLater;
	if (!expected) return 'unknown';
	if (expected.account !== account) return 'refused';
	return (await writePrivateData(expected, write)) ? 'saved' : 'refused';
}

/** Saves a change to the workout in progress, and then removes its copy from localStorage. */
async function saveUnsavedWorkout(
	to: AccountSave,
	{ changeId }: UnsavedWorkout,
	write: (store: IDBObjectStore) => unknown
): Promise<SaveOutcome> {
	const outcome = await savePrivately(to, write);
	const isLatestChange = readUnsavedWorkout(to.account)?.changeId === changeId;
	if (outcome !== 'unknown' && isLatestChange) {
		localStorage.removeItem(unsavedWorkoutKey(to.account));
	}
	return outcome;
}

const readUnsavedWorkout = (account: string) =>
	readJson<UnsavedWorkout>(unsavedWorkoutKey(account));

/** If localStorage is full or blocked, the change is still saved to IndexedDB. */
function keepUnsavedWorkout(account: string, unsaved: UnsavedWorkout) {
	try {
		localStorage.setItem(unsavedWorkoutKey(account), JSON.stringify(unsaved));
	} catch (error) {
		console.warn("Couldn't keep a change to the workout in localStorage", error);
	}
}

/** Another tab may have kept a newer revision since this one was sent. */
function putUnlessOlder(store: IDBObjectStore, received: SetupRevision) {
	const reading = store.get(KEYS.lastWorkingSetup);
	reading.onsuccess = () => {
		const kept: SetupRevision | undefined = reading.result;
		if (!kept || kept.revision <= received.revision) store.put(received, KEYS.lastWorkingSetup);
	};
}

/** Checks in the same transaction as it writes, because another tab may have heard of a clear since. */
function unlessCleared(
	store: IDBObjectStore,
	isCleared: (workoutsClearedAt?: string) => boolean,
	put: () => void
) {
	const reading = store.get(KEYS.workoutsClearedAt);
	reading.onsuccess = () => {
		if (!isCleared(reading.result)) put();
	};
}

/** An offer holds what was done in its workout, so it's cleared with it. */
const isOfferCleared = ({ startedAt }: WorkoutOffer, clearedAt: string | undefined) =>
	!isAfterClear(startedAt, clearedAt);

function keepOffer({ offers, workoutsClearedAt }: AccountWorkouts, offer: WorkoutOffer) {
	if (!isOfferCleared(offer, workoutsClearedAt)) offers.set(offer.id, offer);
}

function putOffer(store: IDBObjectStore, offer: WorkoutOffer) {
	const isCleared = (clearedAt?: string) => isOfferCleared(offer, clearedAt);
	unlessCleared(store, isCleared, () => store.put(offer, KEYS.offer(offer.id)));
}

/** Notes the clear, and deletes the private data from before it. */
async function clearPrivately(store: IDBObjectStore, workoutsClearedAt: string) {
	store.put(workoutsClearedAt, KEYS.workoutsClearedAt);
	const entries = await readEntries(store);
	const before = privateWorkouts(entries);
	const after = privateWorkouts(entries);
	removeCleared(after);
	if (before.workout && !after.workout) store.delete(KEYS.workout);
	for (const id of before.sessions.keys()) {
		if (!after.sessions.has(id)) store.delete(KEYS.session(id));
	}
	for (const id of before.confirmedSets.keys()) {
		if (!after.confirmedSets.has(id)) store.delete(KEYS.confirmedSet(id));
	}
	for (const id of before.offers.keys()) {
		if (!after.offers.has(id)) store.delete(KEYS.offer(id));
	}
}

/** Drops an account's sets and changes that are still to be sent, wherever they're kept. */
async function clearUnsent(account: string, isGone: (unsent: UnsentSet) => boolean) {
	const isTheirsAndGone = (unsent: UnsentSet) => unsent.account === account && isGone(unsent);
	// First, because what's here could otherwise be moved to the queue afterwards.
	for (const unsent of localUnsentSets().filter(isTheirsAndGone)) {
		localStorage.removeItem(localSetKey(account, unsent.id));
	}
	await removeClearedSets(isTheirsAndGone);
}

/** Takes what's from before the last clear out of these workouts. */
function removeCleared(workouts: AccountWorkouts) {
	const { workout, sessions, confirmedSets, waitingSets, offers, workoutsClearedAt } = workouts;
	if (workoutsClearedAt === undefined) return;
	if (workout && isSessionCleared(workout.session, workoutsClearedAt)) delete workouts.workout;
	for (const [id, offer] of offers) {
		if (isOfferCleared(offer, workoutsClearedAt)) offers.delete(id);
	}

	for (const [id, confirmed] of confirmedSets) {
		const session = sessions.get(confirmed.set.sessionId)?.session;
		if (isConfirmedSetCleared(confirmed, session, workoutsClearedAt)) confirmedSets.delete(id);
	}
	for (const [id, unsent] of waitingSets) {
		if (isUnsentSetCleared(unsent, workoutsClearedAt)) waitingSets.delete(id);
	}
	// An old workout that was added again is still needed if it has been changed here since.
	const neededIds = new Set(
		[...confirmedSets.values(), ...waitingSets.values()].map(({ set }) => set.sessionId)
	);
	for (const [id, { session }] of sessions) {
		const isFromBefore = !isAfterClear(session.startedAt, workoutsClearedAt);
		if (isFromBefore && !neededIds.has(id)) sessions.delete(id);
	}
}

/**
 * The first page someone opens is older than the service worker, so nothing has said yet whose device
 * it is. Undefined if the server can't be reached.
 */
async function findOwner(account: string): Promise<Owner | undefined> {
	const before = await readOwner();
	if (before.account === account) return before;
	noteWaitingForServer(account);
	const signedIn = await askWho();
	return signedIn === undefined ? undefined : updateOwner(signedIn, before);
}

/** `removal` is only there if the set is removed on the server now, whatever was sent. */
function confirmedSet(
	sent: DeviceSet | UndoneSet | UnsentSet,
	stored: StoredReply | undefined
): ConfirmedSet {
	const { set, edit } = sent;
	const removal = isUndone(sent) ? sent.removal : undefined;
	if (!stored) return { set, ...(edit && { edit }), ...(removal && { removal }) };

	const { confirmedAt } = stored;
	const confirmed = { set: stored.set, ...(confirmedAt && { confirmedAt }) };
	if (stored.isRemoved) {
		const earlierSend = { id: changeIdOf(sent), editedAt: set.completedAt };
		return { ...confirmed, removal: removal ?? edit ?? earlierSend };
	}
	const change = edit ?? removal;
	return { ...confirmed, ...(change && { edit: change }) };
}

const readWorkoutsClearedAt = async (account: string) =>
	(await readPrivateEntry(account, KEYS.workoutsClearedAt)) as string | undefined;

/** Throws if they don't all fit, and then localStorage is as it was. */
function keepAllInLocalStorage(unsentSets: readonly UnsentSet[]) {
	const entries = unsentSets.map((unsent) => {
		const key = localSetKey(unsent.account, unsent.id);
		return { key, before: localStorage.getItem(key), after: JSON.stringify(unsent) };
	});
	try {
		for (const { key, after } of entries) localStorage.setItem(key, after);
	} catch (error) {
		// All are removed first, so that there's room for what was there before.
		for (const { key } of entries) localStorage.removeItem(key);
		for (const { key, before } of entries) {
			if (before !== null) localStorage.setItem(key, before);
		}
		throw error;
	}
}

function queueUnsentSet(made: UnsentSet) {
	const { id, account } = made;
	makeChange({
		account,
		localChangeId: changeIdOf(made),
		applyTo: (workouts) => addUnsentSet(workouts, made),
		save: async () => {
			// It may have been changed, or sent by another tab, since this was asked for.
			const isStillWanted = () => localChangeId(account, id) === changeIdOf(made);
			let kept = await keepUnsentSet(made, isStillWanted);
			// Another tab may have heard of a clear meanwhile. This is asked after the set is kept, so either
			// this or the other tab's clearing finds it.
			const clearedAt = await readWorkoutsClearedAt(account);
			if (kept && isUnsentSetCleared(kept, clearedAt)) {
				await removeClearedSets(
					(unsent) => unsent.id === id && isUnsentSetCleared(unsent, clearedAt)
				);
				kept = undefined;
			}
			if (isStillWanted()) localStorage.removeItem(localSetKey(account, id));
			// Another tab may have started to send it, and then it's kept differently from what's here.
			const inMemory = workoutsOf(account).waitingSets.get(id);
			const isAsExpected = (kept && changeIdOf(kept)) === (inMemory && changeIdOf(inMemory));
			if (!isAsExpected) void readDeviceAgain();
			return 'saved';
		}
	});
}

/**
 * A confirmed copy is newer than the same one that's waiting, because the page can close before the
 * waiting one is removed. But a set can be changed after it was confirmed.
 */
function addUnsentSet(workouts: AccountWorkouts, made: UnsentSet) {
	const { confirmedSets, waitingSets, workoutsClearedAt } = workouts;
	const { id } = made;
	if (isUnsentSetCleared(made, workoutsClearedAt)) return;
	const confirmed = confirmedSets.get(id);
	const isNewSet = !made.edit && !made.removal;
	if (confirmed && (isNewSet || changeIdOf(confirmed) === changeIdOf(made))) return;

	const waiting = withChange(waitingSets.get(id), made);
	if (!waiting) {
		waitingSets.delete(id);
		return;
	}
	confirmedSets.delete(id);
	waitingSets.set(id, waiting);
}

/** Which change to this set is in localStorage, if any. */
function localChangeId(account: string, setId: string): string | undefined {
	const local = readJson<LocalSet>(localSetKey(account, setId));
	return local && changeIdOf(local);
}

/** Whether this device has changes to send, whoever made them. Those refused don't count. */
export const hasWaitingSets = () =>
	[...workoutsByAccount.values()].some(({ waitingSets }) =>
		[...waitingSets.values()].some(({ refusal }) => !refusal)
	);

/** Someone else may have signed in, or another tab may have saved something. */
async function readDeviceAgain() {
	await logFailure(addWork(deviceQueue, readDevice));
	tellListeners();
}

/** Replaces what's in memory with what's on the device, and any changes that aren't on it yet. */
async function readDevice() {
	const stored = await readPrivateData();
	const queuedSets = await readUnsentSets();
	// This page's own changes are added below. Adding a removal twice would bring back a set that was
	// never sent, as one to remove from the server.
	const pendingIds = new Set(pendingChanges.map(({ localChangeId }) => localChangeId));
	const otherLocalSets = localUnsentSets().filter((unsent) => !pendingIds.has(changeIdOf(unsent)));
	const unsentSets = [...queuedSets, ...otherLocalSets];
	isDatabaseUsable = true;

	owner = stored.owner;
	workoutsByAccount = new Map();
	if (owner.account !== null) {
		workoutsByAccount.set(owner.account, privateWorkouts(stored.entries));
	}
	for (const unsent of unsentSets) addUnsentSet(workoutsOf(unsent.account), unsent);
	for (const { account, applyTo } of pendingChanges) applyTo(workoutsOf(account));
	for (const workouts of workoutsByAccount.values()) removeCleared(workouts);
}

function privateWorkouts(entries: Map<string, unknown>): AccountWorkouts {
	const workouts = noWorkouts();
	workouts.lastWorkingSetup = entries.get(KEYS.lastWorkingSetup) as SetupRevision | undefined;
	workouts.workout = entries.get(KEYS.workout) as WorkoutInProgress | undefined;
	workouts.workoutsClearedAt = entries.get(KEYS.workoutsClearedAt) as string | undefined;
	const saved = entries.get(KEYS.savedData) as { format: number; data: SavedData } | undefined;
	if (saved?.format === SAVED_DATA_FORMAT) workouts.savedData = saved.data;

	for (const [key, value] of entries) {
		if (key.startsWith(KEYS.session(''))) {
			const entry = value as { session: WorkoutSession; isConfirmed: boolean };
			workouts.sessions.set(entry.session.id, entry);
		} else if (key.startsWith(KEYS.confirmedSet(''))) {
			const confirmed = value as ConfirmedSet;
			workouts.confirmedSets.set(confirmed.set.id, confirmed);
		} else if (key.startsWith(KEYS.offer(''))) {
			const offer = value as WorkoutOffer;
			workouts.offers.set(offer.id, offer);
		}
	}
	return workouts;
}

/** Throws unless the device can keep a workout, its sets and changes to them. */
function checkDeviceCanSave() {
	if (!isDatabaseUsable) throw new Error("This device's IndexedDB can't be used");
	const key = `${LOCAL_PREFIX}check`;
	localStorage.setItem(key, 'x'.repeat(1000));
	localStorage.removeItem(key);
}

/**
 * Moves sets whose page closed before they were in the queue. Earlier versions of Ironaut kept
 * everything in localStorage, so the rest of what they left goes too.
 */
function moveOutOfLocalStorage() {
	for (const unsent of localUnsentSets()) queueUnsentSet(unsent);
	for (const key of localKeys()) {
		const account = accountOfKey(key);
		if (key === unsavedWorkoutKey(account)) putBackUnsavedWorkout(account);
	}
	for (const account of new Set(localKeys().map(accountOfKey))) moveEarlierVersion(account);
}

/**
 * Saves a change whose page closed before it was in IndexedDB. It's private data, so it's deleted
 * instead if the device isn't the account's any more, or if that workout has ended.
 */
function putBackUnsavedWorkout(account: string) {
	const unsaved = readUnsavedWorkout(account);
	const isSameWorkout = (inProgress: WorkoutInProgress | undefined) =>
		unsaved !== undefined && inProgress?.session.id === unsaved.workout.session.id;
	if (!unsaved || owner.account !== account || !isSameWorkout(workoutsOf(account).workout)) {
		localStorage.removeItem(unsavedWorkoutKey(account));
		return;
	}

	const { changeId, workout } = unsaved;
	// Another tab may have saved this change or a newer one, or ended the workout, since it was read.
	const isStillWanted = (inProgress: WorkoutInProgress | undefined) =>
		isSameWorkout(inProgress) && readUnsavedWorkout(account)?.changeId === changeId;
	makeChange({
		account,
		applyTo: (workouts) => {
			if (isStillWanted(workouts.workout)) workouts.workout = workout;
		},
		save: (to) =>
			saveUnsavedWorkout(to, unsaved, (store) => {
				const reading = store.get(KEYS.workout);
				reading.onsuccess = () => {
					if (isStillWanted(reading.result)) store.put(workout, KEYS.workout);
				};
			})
	});
}

/** An earlier version kept a set's session apart from it, and sets that were confirmed too. */
type LocalSet = Pick<UnsentSet, 'set' | 'edit' | 'removal'> & {
	session?: WorkoutSession;
	isConfirmed?: boolean;
};
type LocalSession = { session: WorkoutSession; isConfirmed: boolean };

/** Everyone's sets that are in localStorage and not known to be in the queue. */
function localUnsentSets(): UnsentSet[] {
	return localKeys().flatMap((key) => {
		const local = key.includes('/sets/') ? readJson<LocalSet>(key) : undefined;
		if (!local || local.isConfirmed) return [];
		const { set, edit, removal } = local;
		const account = accountOfKey(key);
		const sessionKey = `${LOCAL_PREFIX}${account}/sessions/${set.sessionId}`;
		const session = local.session ?? readJson<LocalSession>(sessionKey)?.session;
		if (!session) return [];
		return [
			{ id: set.id, account, session, set, ...(edit && { edit }), ...(removal && { removal }) }
		];
	});
}

/** Private data, so it's kept only if this is still the account's device. */
function moveEarlierVersion(account: string) {
	const prefix = `${LOCAL_PREFIX}${account}/`;
	const keys = localKeys().filter((key) => key.startsWith(prefix));
	const lastWorkingSetup = readJson<SetupRevision>(prefix + KEYS.lastWorkingSetup);
	const workout = readJson<WorkoutInProgress>(prefix + KEYS.workout);
	const sessionKeys = keys.filter((key) => key.startsWith(`${prefix}sessions/`));
	const sessions = sessionKeys.flatMap((key) => readJson<LocalSession>(key) ?? []);
	const confirmedKeys = keys.filter(
		(key) => key.startsWith(`${prefix}sets/`) && readJson<LocalSet>(key)?.isConfirmed
	);
	const confirmedSets = confirmedKeys.flatMap((key) => {
		const local = readJson<LocalSet>(key);
		if (!local) return [];
		return { set: local.set, ...(local.removal && { removal: local.removal }) };
	});

	const oldKeys = [
		prefix + KEYS.lastWorkingSetup,
		prefix + KEYS.workout,
		...sessionKeys,
		...confirmedKeys
	].filter((key) => keys.includes(key));
	if (oldKeys.length === 0) return;

	makeChange({
		account,
		applyTo: (workouts) => {
			workouts.lastWorkingSetup ??= lastWorkingSetup;
			workouts.workout ??= workout;
			for (const entry of sessions) workouts.sessions.set(entry.session.id, entry);
			for (const confirmed of confirmedSets) {
				workouts.confirmedSets.set(confirmed.set.id, confirmed);
			}
		},
		save: async (to) => {
			const outcome = await savePrivately(to, (store) => {
				if (lastWorkingSetup) store.put(lastWorkingSetup, KEYS.lastWorkingSetup);
				if (workout) store.put(workout, KEYS.workout);
				for (const entry of sessions) store.put(entry, KEYS.session(entry.session.id));
				for (const confirmed of confirmedSets) {
					store.put(confirmed, KEYS.confirmedSet(confirmed.set.id));
				}
			});
			if (outcome !== 'unknown') for (const key of oldKeys) localStorage.removeItem(key);
			return outcome;
		}
	});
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

/** The keys of everything about workouts in localStorage. */
function localKeys(): string[] {
	try {
		const keys = Array.from({ length: localStorage.length }, (_, index) =>
			localStorage.key(index)!
		);
		return keys.filter((key) => key.startsWith(LOCAL_PREFIX));
	} catch {
		return [];
	}
}
