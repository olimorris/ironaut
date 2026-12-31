// The only code that keeps workouts on the device (see docs/adr). Everything is kept per account, so
// what one person did is never shown to, or sent as, another person who signs in here.
//
// It's in two IndexedDB databases. Private data is in `src/lib/offline/store.ts`, and goes when the
// person signs out. Sets the server hasn't confirmed are in `src/lib/offline/queue.ts`, and stay.
//
// Pages read and change a copy in memory, which `loadWorkouts` fills before the app starts, so none of
// them has to wait. IndexedDB finishes writing later, so a new set goes to localStorage first, which
// is written before `setItem` returns. It's moved from there to the queue straight away, or the next
// time the app opens if the page closes first.

import { askWho } from '#lib/offline/ask-who.ts';
import { announceDeviceChange, onDeviceChange } from '#lib/offline/changes.ts';
import { SAVED_DATA_FORMAT } from '#lib/offline/format.ts';
import { keepUnsentSet, readUnsentSets, removeSentSet } from '#lib/offline/queue.ts';
import {
	nobody,
	readOwner,
	readPrivateData,
	updateOwner,
	writePrivateData,
	type Owner
} from '#lib/offline/store.ts';
import type { WorkoutSession, WorkoutSet } from '#lib/history/index.ts';
import type { Setup } from '#lib/setup/index.ts';
import type { WorkoutData } from './active-workout.svelte.ts';
import type { TimerKind } from './components/index.ts';

export interface SetupRevision {
	revision: number;
	setup: Setup;
}

/**
 * The copy of the server's data that workouts are done from without a connection. Its setup is the
 * last working one, which is kept separately.
 */
export interface SavedData extends WorkoutData {
	setIdsConfirmedBefore: readonly string[];
	/** The revision that came with this, if it's broken and an earlier one has to be used. */
	brokenSetupRevision: number | null;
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

export const isUndone = (entry: object): entry is Pick<UndoneSet, 'removal'> => 'removal' in entry;

/** One started before exercises could be swapped doesn't have the last two fields. */
type StoredWorkout = Omit<WorkoutInProgress, 'swappedInExerciseIds' | 'pickedEquipmentIds'> &
	Partial<WorkoutInProgress>;

/** A set, with its removal if it was undone. */
type SetRecord = Pick<DeviceSet, 'set'> | Pick<UndoneSet, 'set' | 'removal'>;

/** A set or removal that isn't confirmed, with the session it's sent after. */
type WaitingSet = SetRecord & { session: WorkoutSession };

/** One account's workouts, as they are in memory. */
interface AccountWorkouts {
	lastWorkingSetup?: SetupRevision;
	workout?: WorkoutInProgress;
	savedData?: SavedData;
	sessions: Map<string, { session: WorkoutSession; isConfirmed: boolean }>;
	confirmedSets: Map<string, SetRecord>;
	waitingSets: Map<string, WaitingSet>;
}

/** A change that's in memory, and is being saved. */
interface PendingChange {
	account: string;
	/** Whose device it was when the change was made. */
	owner: Owner;
	applyTo: (workouts: AccountWorkouts) => void;
	save: (change: PendingChange) => Promise<SaveOutcome>;
}

/**
 * `refused` means the device isn't this account's any more. `unknown` means it can't be told whose it
 * is, because the server can't be reached.
 */
type SaveOutcome = 'saved' | 'refused' | 'unknown';

/** How long to wait before asking again whose device it is, in milliseconds. */
const ASK_AGAIN_AFTER_MS = 5000;

/** The keys of private data. Each session and set has its own, so tabs don't overwrite each other. */
const KEYS = {
	lastWorkingSetup: 'last-working-setup',
	workout: 'workout-in-progress',
	savedData: 'saved-data',
	session: (id: string) => `sessions/${id}`,
	confirmedSet: (id: string) => `sets/${id}`
};

/** What an earlier version kept in place of `savedData`. */
const OLD_WORKOUT_DATA_KEY = 'workout-data';

const LOCAL_PREFIX = 'ironaut-workouts/';
const accountOfKey = (key: string) => key.split('/')[1];
const localSetKey = (account: string, setId: string) => `${LOCAL_PREFIX}${account}/sets/${setId}`;

/** Tells this page's own announcements from other pages'. */
const PAGE_ID: string = crypto.randomUUID();

const listeners = new Set<() => void>();
let owner = nobody;
let workoutsByAccount = new Map<string, AccountWorkouts>();
/** In the order they were made. */
let pendingChanges: PendingChange[] = [];
/** Reads and writes of IndexedDB run one at a time, in order. */
let deviceWork: Promise<unknown> = Promise.resolve();
let isDatabaseUsable = false;
let isListening = false;

/**
 * Reads this device into memory. Call it before anything uses `WorkoutStorage`. It never throws: a
 * device that blocks storage has no workouts, and can't start one.
 */
export async function loadWorkouts() {
	pendingChanges = [];
	await inOrder(readDevice);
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
	let seen;
	do {
		seen = deviceWork;
		await seen;
	} while (seen !== deviceWork);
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
			(store) => store.put(lastWorkingSetup, KEYS.lastWorkingSetup)
		);
	}

	readWorkout(): WorkoutInProgress | undefined {
		const stored: StoredWorkout | undefined = this.#workouts.workout;
		return stored && { swappedInExerciseIds: {}, pickedEquipmentIds: {}, ...stored };
	}

	saveWorkout(changed: WorkoutInProgress) {
		const workout = copy(changed);
		this.#changePrivateData(
			(workouts) => (workouts.workout = workout),
			(store) => store.put(workout, KEYS.workout)
		);
	}

	/** Its session and sets stay, whether or not they've been sent. */
	endWorkout() {
		if (!this.#workouts.workout) return;
		this.#changePrivateData(
			(workouts) => delete workouts.workout,
			(store) => store.delete(KEYS.workout)
		);
	}

	/** Undefined until something has been downloaded, or if another version of the app saved it. */
	readSavedData = () => this.#workouts.savedData;

	/**
	 * Replaces the saved data, and the last working setup if there's a new one, together or not at all.
	 * It's refused if the device has changed hands since `ownerBefore`, which is from before the server
	 * was asked. Unlike other changes, nothing sees this one until it's saved. Rejects if this device
	 * can't save it.
	 */
	async saveDownload(
		{ savedData, workingSetup }: { savedData: SavedData; workingSetup: SetupRevision | null },
		ownerBefore: Owner
	) {
		const saving = deviceWork.then(() =>
			savePrivately({ account: this.#account, owner: ownerBefore }, (store) => {
				store.put({ format: SAVED_DATA_FORMAT, data: savedData }, KEYS.savedData);
				store.delete(OLD_WORKOUT_DATA_KEY);
				if (workingSetup) putUnlessOlder(store, workingSetup);
			})
		);
		await inOrder(() => saving);
		if ((await saving) !== 'saved') return;
		announceDeviceChange(PAGE_ID);
		await readDeviceAgain();
	}

	/** Throws if this device can't save a workout. */
	saveSession(changed: WorkoutSession, { isConfirmed }: { isConfirmed: boolean }) {
		if (!isConfirmed) checkDeviceCanSave();
		const session = copy(changed);
		this.#changePrivateData(
			({ sessions }) => sessions.set(session.id, { session, isConfirmed }),
			(store) => store.put({ session, isConfirmed }, KEYS.session(session.id))
		);
		tellListeners();
	}

	/** Throws if this device can't save the set. */
	saveSet(set: WorkoutSet) {
		this.#keepWaiting({ set });
		tellListeners();
	}

	/**
	 * Marks the set as undone. It isn't deleted, even if it's not confirmed, because it may have reached
	 * the server or be on its way there. It goes with its session, because until then an open page can
	 * have history that still has it. Throws if this device can't save that.
	 */
	undoSet(set: WorkoutSet, undoneAt: Date) {
		const removal = { id: crypto.randomUUID(), editedAt: undoneAt.toISOString() };
		this.#keepWaiting({ set, removal });
		tellListeners();
	}

	/**
	 * Marks what was sent as stored on the server, unless the set was undone while it was sending. It's
	 * private once it's sent, so if the person has signed out, nothing keeps it.
	 */
	confirmSent(sent: DeviceSet | UndoneSet) {
		const { id } = sent.set;
		const waiting = this.#workouts.waitingSets.get(id);
		if (!waiting || isUndone(waiting) !== isUndone(sent)) return;
		const confirmed = recordOf(waiting);
		makeChange({
			account: this.#account,
			applyTo: ({ confirmedSets, waitingSets }) => {
				const current = waitingSets.get(id);
				if (current && isUndone(current) !== isUndone(sent)) return;
				confirmedSets.set(id, confirmed);
				waitingSets.delete(id);
			},
			save: async (change) => {
				// Kept in one place before it's removed from the other, in case the page closes between.
				const outcome = await savePrivately(change, (store) =>
					store.put(confirmed, KEYS.confirmedSet(id))
				);
				if (outcome === 'unknown') return outcome;
				if (isInLocalStorage(change.account, sent)) {
					localStorage.removeItem(localSetKey(change.account, id));
				}
				await removeSentSet(id, (unsent) => isUndone(unsent) === isUndone(sent));
				return outcome;
			}
		});
		tellListeners();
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
			...[...confirmedSets.values()].map((record) => ({ ...record, isConfirmed: true })),
			...[...waitingSets.values()].map((waiting) => ({
				...recordOf(waiting),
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

	/** Every set whose storing or removal the server has confirmed. */
	readConfirmedSetIds = (): string[] => [...this.#workouts.confirmedSets.keys()];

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

	#keepWaiting(changed: SetRecord) {
		const record = copy(changed);
		const { id, sessionId } = record.set;
		const session = this.readSessions().find(({ session }) => session.id === sessionId)?.session;
		if (!session) throw new Error(`The device has no session for the set ${id}`);
		const waiting: WaitingSet = { ...record, session };
		localStorage.setItem(localSetKey(this.#account, id), JSON.stringify(waiting));
		queueWaitingSet(this.#account, waiting);
	}

	#changePrivateData(
		applyTo: (workouts: AccountWorkouts) => void,
		write: (store: IDBObjectStore) => void
	) {
		const save = (change: PendingChange) => savePrivately(change, write);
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
	waitingSets: new Map()
});

function workoutsOf(account: string, all = workoutsByAccount): AccountWorkouts {
	const workouts = all.get(account) ?? noWorkouts();
	all.set(account, workouts);
	return workouts;
}

/** A page's own objects can be Svelte's proxies, which IndexedDB can't keep. */
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

function inOrder(work: () => Promise<unknown>): Promise<void> {
	const done = deviceWork.then(work).then(
		() => {},
		(error) => console.error("Couldn't use this device's storage for workouts", error)
	);
	deviceWork = done;
	return done;
}

/** Changes what's in memory now, and what's on the device as soon as it can. */
function makeChange(made: Omit<PendingChange, 'owner'>) {
	const change = { ...made, owner };
	change.applyTo(workoutsOf(change.account));
	pendingChanges.push(change);
	void inOrder(() => settle(change));
}

async function settle(change: PendingChange) {
	try {
		let outcome = await change.save(change);
		while (outcome === 'unknown') {
			await new Promise((done) => setTimeout(done, ASK_AGAIN_AFTER_MS));
			outcome = await change.save(change);
		}
		if (outcome === 'saved') announceDeviceChange(PAGE_ID);
		else void readDeviceAgain();
	} finally {
		pendingChanges = pendingChanges.filter((pending) => pending !== change);
	}
}

/** Saves private data, if the device is still the account's. */
async function savePrivately(
	{ account, owner }: Pick<PendingChange, 'account' | 'owner'>,
	write: (store: IDBObjectStore) => void
): Promise<SaveOutcome> {
	let expected: Owner | undefined = owner;
	if (owner.account !== account) {
		expected = await findOwner(account);
		if (!expected) return 'unknown';
		if (expected.account !== account) return 'refused';
	}
	return (await writePrivateData(expected, write)) ? 'saved' : 'refused';
}

/** Another tab may have kept a newer revision since this one was sent. */
function putUnlessOlder(store: IDBObjectStore, received: SetupRevision) {
	const reading = store.get(KEYS.lastWorkingSetup);
	reading.onsuccess = () => {
		const kept: SetupRevision | undefined = reading.result;
		if (!kept || kept.revision <= received.revision) store.put(received, KEYS.lastWorkingSetup);
	};
}

/**
 * The first page someone opens is older than the service worker, so nothing has said yet whose device
 * it is. Undefined if the server can't be reached.
 */
async function findOwner(account: string): Promise<Owner | undefined> {
	const before = await readOwner();
	if (before.account === account) return before;
	const signedIn = await askWho();
	return signedIn === undefined ? undefined : updateOwner(signedIn, before);
}

function queueWaitingSet(account: string, waiting: WaitingSet) {
	const { id } = waiting.set;
	makeChange({
		account,
		applyTo: (workouts) => addWaitingSet(workouts, waiting),
		save: async () => {
			// It may have been undone, or sent by another tab, since this was asked for.
			const isStillWanted = () => isInLocalStorage(account, waiting);
			await keepUnsentSet({ ...waiting, id, account }, isStillWanted);
			if (isStillWanted()) localStorage.removeItem(localSetKey(account, id));
			return 'saved';
		}
	});
}

/**
 * A confirmed copy is newer than one that's waiting, because the page can close before the waiting one
 * is removed. But a set can be undone after it was confirmed.
 */
function addWaitingSet({ confirmedSets, waitingSets }: AccountWorkouts, waiting: WaitingSet) {
	const { id } = waiting.set;
	const confirmed = confirmedSets.get(id);
	if (confirmed && (isUndone(confirmed) || !isUndone(waiting))) return;
	const earlier = waitingSets.get(id);
	if (earlier && isUndone(earlier) && !isUndone(waiting)) return;
	confirmedSets.delete(id);
	waitingSets.set(id, waiting);
}

/** Whether localStorage has this set as it is here, undone or not. */
function isInLocalStorage(account: string, record: SetRecord) {
	const local = readJson<LocalSet>(localSetKey(account, record.set.id));
	return local !== undefined && isUndone(local) === isUndone(record);
}

/** Someone else may have signed in, or another tab may have saved something. */
async function readDeviceAgain() {
	await inOrder(readDevice);
	tellListeners();
}

/** Replaces what's in memory with what's on the device, and any changes that aren't on it yet. */
async function readDevice() {
	const stored = await readPrivateData();
	const queued = (await readUnsentSets()).map((unsent) => ({
		account: unsent.account,
		waiting: { ...recordOf(unsent), session: unsent.session }
	}));
	const unsentSets = [...queued, ...localWaitingSets()];
	isDatabaseUsable = true;

	owner = stored.owner;
	workoutsByAccount = new Map();
	if (owner.account !== null) {
		workoutsByAccount.set(owner.account, privateWorkouts(stored.entries));
	}
	for (const { account, waiting } of unsentSets) addWaitingSet(workoutsOf(account), waiting);
	for (const { account, applyTo } of pendingChanges) applyTo(workoutsOf(account));
}

function privateWorkouts(entries: Map<string, unknown>): AccountWorkouts {
	const workouts = noWorkouts();
	workouts.lastWorkingSetup = entries.get(KEYS.lastWorkingSetup) as SetupRevision | undefined;
	workouts.workout = entries.get(KEYS.workout) as WorkoutInProgress | undefined;
	const saved = entries.get(KEYS.savedData) as { format: number; data: SavedData } | undefined;
	if (saved?.format === SAVED_DATA_FORMAT) workouts.savedData = saved.data;

	for (const [key, value] of entries) {
		if (key.startsWith(KEYS.session(''))) {
			const entry = value as { session: WorkoutSession; isConfirmed: boolean };
			workouts.sessions.set(entry.session.id, entry);
		} else if (key.startsWith(KEYS.confirmedSet(''))) {
			const record = value as SetRecord;
			workouts.confirmedSets.set(record.set.id, record);
		}
	}
	return workouts;
}

/** Throws unless the device can keep a workout and the sets done in it. */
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
	for (const { account, waiting } of localWaitingSets()) queueWaitingSet(account, waiting);
	for (const account of new Set(localKeys().map(accountOfKey))) moveEarlierVersion(account);
}

/** An earlier version kept a set's session apart from it, and sets that were confirmed too. */
type LocalSet = SetRecord & { session?: WorkoutSession; isConfirmed?: boolean };
type LocalSession = { session: WorkoutSession; isConfirmed: boolean };

/** Only the set and any removal, without what's kept beside them. */
const recordOf = ({
	set,
	removal
}: {
	set: WorkoutSet;
	removal?: UndoneSet['removal'];
}): SetRecord => (removal ? { set, removal } : { set });

/** Everyone's sets that are in localStorage and not known to be in the queue. */
function localWaitingSets(): { account: string; waiting: WaitingSet }[] {
	return localKeys().flatMap((key) => {
		const local = key.includes('/sets/') ? readJson<LocalSet>(key) : undefined;
		if (!local || local.isConfirmed) return [];
		const record = recordOf(local);
		const account = accountOfKey(key);
		const sessionKey = `${LOCAL_PREFIX}${account}/sessions/${record.set.sessionId}`;
		const session = local.session ?? readJson<LocalSession>(sessionKey)?.session;
		return session ? [{ account, waiting: { ...record, session } }] : [];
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
		return local ? recordOf(local) : [];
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
			for (const record of confirmedSets) workouts.confirmedSets.set(record.set.id, record);
		},
		save: async (change) => {
			const outcome = await savePrivately(change, (store) => {
				if (lastWorkingSetup) store.put(lastWorkingSetup, KEYS.lastWorkingSetup);
				if (workout) store.put(workout, KEYS.workout);
				for (const entry of sessions) store.put(entry, KEYS.session(entry.session.id));
				for (const record of confirmedSets) store.put(record, KEYS.confirmedSet(record.set.id));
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
