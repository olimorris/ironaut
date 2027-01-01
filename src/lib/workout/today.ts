// What the Today screen shows, and starting a workout from it.

import { changeIdOf } from '#lib/offline/queue.ts';
import { defaultSetup, validateSetup } from '#lib/setup/index.ts';
import type { SessionWithSets, WorkoutSession } from '#lib/history/index.ts';
import { confirmedBeforeRead, type ReadFromServer } from './merge-history.ts';
import { planDay } from './planned-exercises.ts';
import { dayNameOf, isWorkoutComplete } from './progress.ts';
import { fullDaysBetween, localDate, nextDay, UNPLANNED_WORKOUT_DAY } from './rotation.ts';
import type {
	DeviceSession,
	DeviceSet,
	SetupRevision,
	WorkoutInProgress,
	WorkoutStorage
} from './storage.ts';

export interface TodayData extends ReadFromServer {
	/** The person's setup as the server sent it, which might be broken. */
	received: { revision: number; setup: unknown };
	exercises: readonly { id: string; name: string }[];
	/** Every session the server has. One with no sets left doesn't count as a workout. */
	sessions: readonly (WorkoutSession & { hasSets: boolean })[];
}

export interface DayChoice {
	key: string;
	name: string;
	exerciseNames: string[];
}

export interface TodayView {
	/** The name of the day being trained. Null when no workout is in progress. */
	dayInProgress: string | null;
	/** What a new workout would use. */
	setupForNewWorkouts: SetupRevision;
	/** True when the setup that arrived is broken, so an earlier one is used. */
	isReceivedSetupBroken: boolean;
	nextDay: DayChoice;
	otherDays: DayChoice[];
	/** Set when the person has had less rest than the setup asks for. */
	shortRest: { fullDaysRested: number; minRestDays: number } | null;
	unsentSetCount: number;
}

/**
 * Updates the device from data that has just arrived. Call it once for each load, and not when the
 * device's storage changes: two open tabs would keep answering each other's saves, and older data
 * can't say whether a set confirmed since then is in the server's history.
 */
export function receiveTodayData(storage: WorkoutStorage, data: TodayData) {
	forgetSentWorkouts(storage, data);
	keepWorkingSetup(storage, data);
}

/** What to show Today from without a connection. Undefined if nothing has been downloaded. */
export function savedTodayData(storage: WorkoutStorage): TodayData | undefined {
	const saved = storage.readSavedData();
	if (!saved) return undefined;
	const { exercises, history, changeIdsConfirmedBefore, brokenSetupRevision } = saved;
	return {
		received: latestSetup(storage.readLastWorkingSetup(), brokenSetupRevision),
		exercises,
		sessions: toTodaySessions(history),
		changeIdsConfirmedBefore
	};
}

export const toTodaySessions = (history: readonly SessionWithSets[]): TodayData['sessions'] =>
	history.map(({ sets, ...session }) => ({ ...session, hasSets: sets.length > 0 }));

/** A broken setup isn't kept, so null stands in for it. `openToday` then says so and falls back. */
function latestSetup(
	lastWorking: SetupRevision | undefined,
	brokenRevision: number | null
): TodayData['received'] {
	if (lastWorking && lastWorking.revision >= (brokenRevision ?? 0)) return lastWorking;
	return { revision: brokenRevision ?? 1, setup: null };
}

/** Works out what to show. */
export function openToday(storage: WorkoutStorage, data: TodayData, now: Date): TodayView {
	const workout = readUnfinishedWorkout(storage);
	const { setupInUse, isReceivedSetupBroken } = chooseSetup(storage, data);
	const { programme } = setupInUse.setup;
	const past = pastSessions(storage, data);

	const next = nextDay(
		programme,
		past.map(({ setupDay }) => setupDay)
	);
	const names = new Map(data.exercises.map(({ id, name }) => [id, name]));
	const choices = Object.entries(programme.days).map(([key, day]) => ({
		key,
		name: day.name,
		exerciseNames: day.exercises.map(({ exercise }) => names.get(exercise) ?? 'Unknown exercise')
	}));

	return {
		dayInProgress: workout ? dayNameOf(workout) : null,
		setupForNewWorkouts: setupInUse,
		isReceivedSetupBroken,
		nextDay: choices.find(({ key }) => key === next)!,
		otherDays: choices.filter(({ key }) => key !== next),
		shortRest: findShortRest(programme.minRestDays ?? 0, past.at(-1), now),
		unsentSetCount: storage.countWaitingSets()
	};
}

/** Starts a workout, unless one is already in progress. Throws if the device can't save it. */
export function startWorkout(
	storage: WorkoutStorage,
	setupRevision: SetupRevision,
	setupDay: string,
	now: Date
) {
	saveNewWorkout(storage, setupRevision, setupDay, now);
}

/**
 * Starts a day whose sets can be done in any order, for `OpenWorkout`. Like `startWorkout`, it does
 * nothing if a workout is already in progress, and throws if the device can't save it.
 */
export function startOpenWorkout(
	storage: WorkoutStorage,
	setupRevision: SetupRevision,
	setupDay: string,
	now: Date
) {
	const exercises = planDay(setupRevision.setup, setupDay);
	const plan = { exercises, highestPositionUsed: exercises.length };
	saveNewWorkout(storage, setupRevision, setupDay, now, plan);
}

/** As `startOpenWorkout`, but with no exercises. The person adds them as they go. */
export function startUnplannedWorkout(
	storage: WorkoutStorage,
	setupRevision: SetupRevision,
	now: Date
) {
	const plan = { exercises: [], highestPositionUsed: 0 };
	saveNewWorkout(storage, setupRevision, UNPLANNED_WORKOUT_DAY, now, plan);
}

function saveNewWorkout(
	storage: WorkoutStorage,
	{ setup, revision }: SetupRevision,
	setupDay: string,
	now: Date,
	plan: Pick<WorkoutInProgress, 'exercises' | 'highestPositionUsed'> = {}
) {
	// It may have been started in another tab since Today was drawn.
	if (readUnfinishedWorkout(storage)) return;

	const session: WorkoutSession = {
		id: crypto.randomUUID(),
		date: localDate(now),
		startedAt: storage.laterThanClear(now).toISOString(),
		setupDay
	};
	storage.saveSession(session, { isConfirmed: false });
	storage.saveWorkout({
		session,
		setup,
		revision,
		startingWeightsKg: {},
		typedStartingWeight: null,
		enteredSet: null,
		timerStartPressedAt: {},
		swappedInExerciseIds: {},
		pickedEquipmentIds: {},
		...plan
	});
}

/**
 * Starts a workout for the screen that its setup asks for. It keeps that screen until it ends, because
 * only a workout for the one-page screen has its own list of exercises. Returns why it couldn't start,
 * or null if it did.
 */
export function tryToStartWorkout(...args: Parameters<typeof startWorkout>): string | null {
	const [, { setup }] = args;
	const start = setup.screens.workoutStyle === 'one-page' ? startOpenWorkout : startWorkout;
	return trySaving(() => start(...args));
}

/** As `tryToStartWorkout`, for one with no exercises, which is always done on the one-page screen. */
export const tryToStartEmptyWorkout = (
	...args: Parameters<typeof startUnplannedWorkout>
): string | null => trySaving(() => startUnplannedWorkout(...args));

function trySaving(start: () => void): string | null {
	try {
		start();
		return null;
	} catch (error) {
		console.error("Couldn't save the new workout on this device", error);
		return "This device can't save a workout. Free up some space on it, or leave private browsing, then try again.";
	}
}

/** Ends a workout whose last set was saved just before the page closed. */
function readUnfinishedWorkout(storage: WorkoutStorage): WorkoutInProgress | undefined {
	const workout = storage.readWorkout();
	if (!workout) return undefined;
	const sets = storage.readSets(workout.session.id).map(({ set }) => set);
	if (!isWorkoutComplete(workout, sets)) return workout;
	storage.endWorkout();
	return undefined;
}

/**
 * Once the server's history has a finished workout, the device's own record of it isn't needed. It
 * stays until the saved data takes it into account too, or it would be missing offline.
 */
function forgetSentWorkouts(storage: WorkoutStorage, { sessions }: TodayData) {
	const workout = readUnfinishedWorkout(storage);
	const receivedIds = new Set(sessions.map(({ id }) => id));
	for (const entry of storage.readSessions()) {
		const { id } = entry.session;
		const isFinished = id !== workout?.session.id;
		if (receivedIds.has(id) && isFinished && isInSavedData(entry, storage)) {
			storage.forgetSentSession(entry);
		}
	}
}

/** Also true if nothing has been downloaded yet, because the first download will have it. */
function isInSavedData({ sets, undoneSets }: DeviceSession, storage: WorkoutStorage): boolean {
	const saved = storage.readSavedData();
	if (!saved) return true;
	// A changed set has the ID of its change here, because the saved history can have it from before.
	const knownIds = new Set([
		...saved.changeIdsConfirmedBefore,
		...saved.history.flatMap((session) => session.sets.map(({ id }) => id))
	]);
	return [...sets, ...undoneSets].every((entry) => knownIds.has(changeIdOf(entry)));
}

const validateReceived = ({ received, exercises }: TodayData) =>
	validateWith(exercises, received.setup);

const validateWith = (exercises: readonly { id: string }[], setup: unknown) =>
	validateSetup(setup, new Set(exercises.map(({ id }) => id)));

/** Keeps the setup that arrived if it works, unless another tab has already kept a newer one. */
function keepWorkingSetup(storage: WorkoutStorage, data: TodayData) {
	const { revision } = data.received;
	const validation = validateReceived(data);
	const kept = storage.readLastWorkingSetup();
	if (!validation.ok || (kept && kept.revision > revision)) return;
	// Offline it's checked against the saved exercises. If it uses one that isn't there yet, the next
	// refresh brings both, and until then the setup that's kept is the one that works.
	const saved = storage.readSavedData();
	if (saved && !validateWith(saved.exercises, validation.setup).ok) return;
	try {
		storage.saveLastWorkingSetup({ revision, setup: validation.setup });
	} catch (error) {
		// Today can still be shown. Starting a workout says that the device can't save.
		console.error("Couldn't keep the setup on this device", error);
	}
}

/** The setup that arrived if it works, or else the last one that did, or else the built-in one. */
function chooseSetup(
	storage: WorkoutStorage,
	data: TodayData
): { setupInUse: SetupRevision; isReceivedSetupBroken: boolean } {
	const validation = validateReceived(data);
	if (validation.ok) {
		const setupInUse = { revision: data.received.revision, setup: validation.setup };
		return { setupInUse, isReceivedSetupBroken: false };
	}

	const lastWorking = storage.readLastWorkingSetup();
	// It can have stopped working since, such as when an update changes the setup format.
	const stillWorks = lastWorking && validateWith(data.exercises, lastWorking.setup).ok;
	// Everyone starts with the default setup as revision 1 (docs/adr/0014).
	const setupInUse = stillWorks ? lastWorking : { revision: 1, setup: defaultSetup };
	return { setupInUse, isReceivedSetupBroken: true };
}

/**
 * Finished workouts from the server and those still on the device, oldest first. The server can have
 * a session without its sets, so one on the device counts even then. `receiveTodayData` has already
 * removed those that the downloaded copy takes into account too. One whose sets were all undone doesn't
 * count, even if the server hasn't been told. Nor does one whose sets the server had all confirmed
 * before its history was read, and which has none there: they've since been removed.
 */
export function pastSessions(
	storage: WorkoutStorage,
	{ sessions, ...read }: TodayData
): WorkoutSession[] {
	const onDevice = storage.readSessions();
	const undoneSessionIds = new Set(onDevice.filter(hasNoSetsLeft).map(({ session }) => session.id));
	const onServer = sessions.filter(({ id, hasSets }) => hasSets && !undoneSessionIds.has(id));
	const countedIds = new Set(onServer.map(({ id }) => id));
	const isInServersHistory = confirmedBeforeRead(read);
	const isNewSinceRead = (entry: DeviceSet) => !entry.isConfirmed || !isInServersHistory(entry);
	const onlyOnDevice = onDevice
		.filter(({ session, sets }) => sets.some(isNewSinceRead) && !countedIds.has(session.id))
		.map(({ session }) => session);
	return [...onServer, ...onlyOnDevice].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

/** Whether every set was removed, as far as this device knows. */
function hasNoSetsLeft({ sets, undoneSets }: DeviceSession): boolean {
	if (sets.length > 0 || undoneSets.length === 0) return false;
	const removals = undoneSets.map(({ removal }) => removal);
	const latest = removals.reduce((a, b) => (b.editedAt > a.editedAt ? b : a));
	return !latest.leavesOtherSets;
}

function findShortRest(
	minRestDays: number,
	lastSession: WorkoutSession | undefined,
	now: Date
): TodayView['shortRest'] {
	if (!lastSession) return null;
	const fullDaysRested = fullDaysBetween(lastSession.date, localDate(now));
	return fullDaysRested < minRestDays ? { fullDaysRested, minRestDays } : null;
}
