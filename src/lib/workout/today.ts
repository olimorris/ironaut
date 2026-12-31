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

/** Works out what to show. It also tidies up what the server now has, and keeps a working setup. */
export function openToday(storage: WorkoutStorage, data: TodayData, now: Date): TodayView {
	const workout = readUnfinishedWorkout(storage);
	forgetSentWorkouts(storage, data, workout);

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
		timerStartPressedAt: {}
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
function forgetSentWorkouts(
	storage: WorkoutStorage,
	{ sessions }: TodayData,
	workout: WorkoutInProgress | undefined
) {
	const receivedIds = new Set(sessions.map(({ id }) => id));
	for (const entry of storage.readSessions()) {
		const { id } = entry.session;
		if (receivedIds.has(id) && id !== workout?.session.id) storage.forgetSentSession(entry);
	}
}

/** The setup that arrived if it works, or else the last one that did, or else the built-in one. */
function chooseSetup(
	storage: WorkoutStorage,
	{ received, exercises }: TodayData
): { setupInUse: SetupRevision; isReceivedSetupBroken: boolean } {
	const exerciseIds = new Set(exercises.map(({ id }) => id));
	const validation = validateSetup(received.setup, exerciseIds);
	if (validation.ok) {
		const setupInUse = { revision: received.revision, setup: validation.setup };
		try {
			storage.saveLastWorkingSetup(setupInUse);
		} catch (error) {
			// Today can still be shown. Starting a workout says that the device can't save.
			console.error("Couldn't keep the setup on this device", error);
		}
		return { setupInUse, isReceivedSetupBroken: false };
	}

	const lastWorking = storage.readLastWorkingSetup();
	// It can have stopped working since, such as when an update changes the setup format.
	const stillWorks = lastWorking && validateSetup(lastWorking.setup, exerciseIds).ok;
	// The server stores the default setup as everyone's revision 1 (docs/adr/0014).
	const setupInUse = stillWorks ? lastWorking : { revision: 1, setup: defaultSetup };
	return { setupInUse, isReceivedSetupBroken: true };
}

/** Finished workouts from the server and those still on the device, oldest first. */
function pastSessions(storage: WorkoutStorage, { sessions }: TodayData): WorkoutSession[] {
	const receivedIds = new Set(sessions.map(({ id }) => id));
	const onlyOnDevice = storage
		.readSessions()
		.filter(({ session, sets }) => sets.length > 0 && !receivedIds.has(session.id))
		.map(({ session }) => session);
	return [...sessions.filter(({ hasSets }) => hasSets), ...onlyOnDevice].sort((a, b) =>
		a.startedAt.localeCompare(b.startedAt)
	);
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
