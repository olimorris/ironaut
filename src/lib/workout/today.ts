// What the Today screen shows, and starting a workout from it.

import { defaultSetup, validateSetup } from '#lib/setup/index.ts';
import type { WorkoutSession } from '#lib/history/index.ts';
import { isWorkoutComplete } from './progress.ts';
import { fullDaysBetween, localDate, nextDay } from './rotation.ts';
import type { SetupRevision, WorkoutInProgress, WorkoutStorage } from './storage.ts';

export interface TodayData {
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

	const waitingSets = storage
		.readSessions()
		.flatMap(({ sets }) => sets.filter(({ isConfirmed }) => !isConfirmed));

	return {
		dayInProgress: workout ? workout.setup.programme.days[workout.session.setupDay].name : null,
		setupForNewWorkouts: setupInUse,
		isReceivedSetupBroken,
		nextDay: choices.find(({ key }) => key === next)!,
		otherDays: choices.filter(({ key }) => key !== next),
		shortRest: findShortRest(programme.minRestDays ?? 0, past.at(-1), now),
		unsentSetCount: waitingSets.length
	};
}

/** Starts a workout, unless one is already in progress. Throws if the device can't save it. */
export function startWorkout(
	storage: WorkoutStorage,
	{ setup, revision }: SetupRevision,
	setupDay: string,
	now: Date
) {
	// It may have been started in another tab since Today was drawn.
	if (readUnfinishedWorkout(storage)) return;

	const session: WorkoutSession = {
		id: crypto.randomUUID(),
		date: localDate(now),
		startedAt: now.toISOString(),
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
		pickedEquipmentIds: {}
	});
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

/** Once the server's history has a finished workout, the device's copy isn't needed. */
function forgetSentWorkouts(storage: WorkoutStorage, { sessions }: TodayData) {
	const workout = readUnfinishedWorkout(storage);
	const receivedIds = new Set(sessions.map(({ id }) => id));
	for (const entry of storage.readSessions()) {
		const { id } = entry.session;
		if (receivedIds.has(id) && id !== workout?.session.id) storage.forgetSentSession(entry);
	}
}

function validateReceived({ received, exercises }: TodayData) {
	return validateSetup(received.setup, new Set(exercises.map(({ id }) => id)));
}

/** Keeps the setup that arrived if it works, unless another tab has already kept a newer one. */
function keepWorkingSetup(storage: WorkoutStorage, data: TodayData) {
	const { revision } = data.received;
	const validation = validateReceived(data);
	const kept = storage.readLastWorkingSetup();
	if (!validation.ok || (kept && kept.revision > revision)) return;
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
	const exerciseIds = new Set(data.exercises.map(({ id }) => id));
	const stillWorks = lastWorking && validateSetup(lastWorking.setup, exerciseIds).ok;
	// The server stores the default setup as everyone's revision 1 (docs/adr/0014).
	const setupInUse = stillWorks ? lastWorking : { revision: 1, setup: defaultSetup };
	return { setupInUse, isReceivedSetupBroken: true };
}

/**
 * Finished workouts from the server and those still on the device, oldest first. The server can have
 * a session without its sets, so one on the device counts even then. `receiveTodayData` has already
 * removed those whose sets were all sent, which may since have been removed in History. One whose
 * sets were all undone doesn't count, even if the server hasn't been told.
 */
function pastSessions(storage: WorkoutStorage, { sessions }: TodayData): WorkoutSession[] {
	const onDevice = storage.readSessions();
	const undoneSessionIds = new Set(
		onDevice
			.filter(({ sets, undoneSets }) => sets.length === 0 && undoneSets.length > 0)
			.map(({ session }) => session.id)
	);
	const onServer = sessions.filter(({ id, hasSets }) => hasSets && !undoneSessionIds.has(id));
	const countedIds = new Set(onServer.map(({ id }) => id));
	const onlyOnDevice = onDevice
		.filter(({ session, sets }) => sets.length > 0 && !countedIds.has(session.id))
		.map(({ session }) => session);
	return [...onServer, ...onlyOnDevice].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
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
