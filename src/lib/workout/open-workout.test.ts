// Does workouts whose sets can be done in any order, with the real pages' data, routes and database.
// Only the browser's storage and the connection are stand-ins.

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { weightsOf } from '#lib/equipment/index.ts';
import type { WorkoutSet } from '#lib/history/index.ts';
import { ACCOUNT_HEADER, NOBODY } from '#lib/offline/format.ts';
import { readOwner, readPrivateData, updateOwner, writePrivateData } from '#lib/offline/store.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import { addAccount } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { setupRevisions } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { changeEquipment, listEquipment, removeEquipment } from '#lib/server/equipment/index.ts';
import { listUserExercises } from '#lib/server/exercises/index.ts';
import { addSession, addSet, readHistory } from '#lib/server/history/index.ts';
import { readOfflineDownload } from '#lib/server/offline/index.ts';
import { setWeightUnit } from '#lib/server/weight/unit.ts';
import {
	defaultSetup,
	heavyDutyExampleSetup,
	type ExerciseInDay,
	type Setup
} from '#lib/setup/index.ts';
import { workOutWarmupSets } from '#lib/warmups/index.ts';
import { toTodayData, type TodayPageData } from './today/screen.ts';
import { load as loadToday } from '../../routes/+page.server.ts';
import { POST as postSession } from '../../routes/api/v1/sessions/+server.ts';
import { POST as postSet } from '../../routes/api/v1/sets/+server.ts';
import { POST as postSetEdit } from '../../routes/api/v1/sets/edits/+server.ts';
import {
	groupByExercise,
	listWorkouts,
	savedHistoryList,
	savedHistoryWorkout
} from '../../routes/history/history-view.ts';
import { dayNameReader } from '../../routes/history/names.server.ts';
import { load as loadWorkout } from '../../routes/workout/+page.server.ts';
import { GET as getAccount } from '../../routes/workout/account/+server.ts';
import { ActiveWorkout, describeSetsToDelete, type WorkoutData } from './active-workout.svelte.ts';
import { openInProgress } from './in-progress.ts';
import { OnePageWorkout, type ExerciseBlock } from './one-page.svelte.ts';
import { OpenWorkout } from './open-workout.svelte.ts';
import { UNPLANNED_WORKOUT_DAY } from './rotation.ts';
import { sendWaitingSets } from './send.ts';
import {
	loadWorkouts,
	ownerInMemory,
	onWorkoutStorageChange,
	workoutsSaved,
	WorkoutStorage,
	type SetType,
	type WorkoutInProgress
} from './storage.ts';
import {
	openToday,
	receiveTodayData,
	savedTodayData,
	startOpenWorkout,
	startUnplannedWorkout,
	startWorkout,
	toTodaySessions,
	tryToStartWorkout
} from './today.ts';
import { openWorkouts } from './workouts.ts';

const BENCH = 'barbell-bench-press';
const MACHINE_PRESS = 'machine-chest-press';
const EVERY_DATE = { from: '0000-01-01', to: '9999-12-31' };
const MINUTE_MS = 60_000;

let db: Db;
let ann: User;
/** What the device's localStorage holds. */
let localEntries: Map<string, string>;
/** Runs before the server gets a request. It can hold it up, or throw as a lost connection does. */
let beforeRequest: (path: string) => unknown;
/** Runs once the server has answered. It can throw, as when the reply is lost on its way back. */
let beforeReply: (path: string) => unknown;
let sentPaths: string[];
let sending: Promise<void>;
let stopListening: () => void;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 31, 12) });
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	db = createTestDb();
	ann = await addAccount(db, 'Ann');
	localEntries = new Map();
	sentPaths = [];
	beforeRequest = () => {};
	beforeReply = () => {};
	sending = Promise.resolve();
	stopListening = () => {};
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => localEntries.get(key) ?? null,
		setItem: (key: string, value: string) => void localEntries.set(key, value),
		removeItem: (key: string) => void localEntries.delete(key),
		key: (index: number) => [...localEntries.keys()][index] ?? null,
		get length() {
			return localEntries.size;
		}
	});
	vi.stubGlobal('addEventListener', vi.fn());
	vi.stubGlobal('removeEventListener', vi.fn());
	vi.stubGlobal('indexedDB', new IDBFactory());
	vi.stubGlobal('fetch', async () => {
		return new Response('ok', { headers: { [ACCOUNT_HEADER]: String(ann.id) } });
	});
	await loadWorkouts();
	return async () => {
		stopListening();
		await sending;
		await workoutsSaved();
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	};
});

const routes: Record<string, (event: never) => unknown> = {
	'/workout/account': getAccount,
	'/api/v1/sessions': postSession,
	'/api/v1/sets': postSet,
	'/api/v1/sets/edits': postSetEdit
};

const connection = (async (path: string, init: RequestInit = {}) => {
	await beforeRequest(path);
	sentPaths.push(path);
	const request = new Request(`http://localhost${path}`, init);
	const reply = (await routes[path]({ locals: { user: ann }, request } as never)) as Response;
	reply.headers.set(ACCOUNT_HEADER, String(ann.id));
	await beforeReply(path);
	return reply;
}) as typeof fetch;

function loseConnection() {
	beforeRequest = () => {
		throw new TypeError('Failed to fetch');
	};
}

const reconnect = () => (beforeRequest = () => {});

const storage = () => new WorkoutStorage(ann.id);

const pageData = async <T>(load: (event: never) => unknown) =>
	structuredClone(await load({ locals: { user: ann } } as never)) as T;

async function reopenApp() {
	await workoutsSaved();
	await loadWorkouts();
}

async function today() {
	await reopenApp();
	const data = toTodayData(await pageData<TodayPageData>(loadToday));
	receiveTodayData(storage(), data);
	return openToday(storage(), data, new Date());
}

/** Opens the workout as a page does, which is also what a reload does. */
async function openWorkout(given?: WorkoutData): Promise<OpenWorkout> {
	await reopenApp();
	return openWithoutReload(given ?? (await pageData<WorkoutData>(loadWorkout)));
}

function openWithoutReload(data: WorkoutData): OpenWorkout {
	stopListening();
	const workout = new OpenWorkout(storage(), storage().readWorkout()!, data, () => {
		sending = sendWaitingSets(storage(), connection);
	});
	stopListening = onWorkoutStorageChange(() => workout.refresh());
	return workout;
}

async function startDay(day = 'push', setup = defaultSetup) {
	startOpenWorkout(storage(), { setup, revision: 2 }, day, new Date());
	return openWorkout();
}

async function startUnplanned(setup = defaultSetup) {
	startUnplannedWorkout(storage(), { setup, revision: 2 }, new Date());
	return openWorkout();
}

/** Marks a set done a minute after the last change, without waiting for it to be sent. */
function markDone(workout: OpenWorkout, setId: string) {
	vi.setSystemTime(Date.now() + MINUTE_MS);
	workout.markDone(setId);
}

function undo(workout: OpenWorkout, setId: string) {
	vi.setSystemTime(Date.now() + MINUTE_MS);
	workout.undo(setId);
}

const exerciseAt = (workout: OpenWorkout, position: number) =>
	workout.exercises.find((exercise) => exercise.position === position)!;
const setsAt = (workout: OpenWorkout, position: number) => exerciseAt(workout, position).sets;
const warmupsAt = (workout: OpenWorkout, position: number) =>
	setsAt(workout, position).filter(({ type }) => type === 'warmup');
const workingAt = (workout: OpenWorkout, position: number) =>
	setsAt(workout, position).filter(({ type }) => type !== 'warmup');
const setWithId = (workout: OpenWorkout, id: string) =>
	workout.exercises.flatMap(({ sets }) => sets).find((set) => set.id === id)!;

const history = () => readHistory(db, ann.id, EVERY_DATE);
const storedSets = () => history().flatMap(({ sets }) => sets);
const annsEquipment = (type: string) =>
	listEquipment(db, ann.id).find((piece) => piece.type === type)!;

const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

/** Puts a past workout on the server, with these sets of the bench press. */
function storeWorkout(
	number: number,
	date: string,
	sets: Partial<WorkoutSet>[] = [{}],
	setupDay = 'push'
) {
	const startedAt = `${date}T10:00:00.000Z`;
	addSession(db, ann.id, { id: uuid(number), date, startedAt, setupDay });
	for (const [index, change] of sets.entries()) {
		addSet(db, ann.id, {
			id: uuid(number * 1000 + index),
			sessionId: uuid(number),
			exercise: BENCH,
			equipment: annsEquipment('barbell').id,
			position: 1,
			weightKg: 60,
			fullReps: 8,
			partialReps: 0,
			restPauseReps: 0,
			isWarmup: false,
			reachedFailure: false,
			setupRevision: 1,
			completedAt: startedAt,
			...change
		});
	}
}

/** Downloads what workouts need without a connection, as a refresh does. */
async function download() {
	// The server says whose device it is before anything private can be saved.
	storage().saveLastWorkingSetup({ revision: 1, setup: defaultSetup });
	await workoutsSaved();
	const { currentSetup, ...data } = structuredClone(readOfflineDownload(db, ann.id));
	await loadWorkouts();
	await storage().saveDownload(
		{
			savedData: {
				...data,
				changeIdsConfirmedBefore: storage().readConfirmedChangeIds(),
				brokenSetupRevision: null
			},
			workingSetup: currentSetup as { revision: number; setup: Setup }
		},
		ownerInMemory()
	);
	expect(storage().readSavedData()).toBeDefined();
}

function useSetup(setup: Setup, revision = 2) {
	db.insert(setupRevisions).values({ userId: ann.id, revision, setup }).run();
}

describe('the screen a workout starts on', () => {
	test.each([
		[undefined, OnePageWorkout],
		['one-page', OnePageWorkout],
		['one-set', ActiveWorkout]
	] as const)('with the workout style %s in the setup', async (workoutStyle, Screen) => {
		const setup = structuredClone(defaultSetup);
		setup.screens.workoutStyle = workoutStyle;

		expect(tryToStartWorkout(storage(), { setup, revision: 1 }, 'push', new Date())).toBeNull();

		await reopenApp();
		const data = await pageData<WorkoutData>(loadWorkout);
		expect(openInProgress(storage(), storage().readWorkout()!, data)).toBeInstanceOf(Screen);
	});

	test('stays one set at a time for a workout already started that way', async () => {
		expect(defaultSetup.screens.workoutStyle).toBeUndefined();
		// As a setup that left the style out used to start one.
		startWorkout(storage(), { setup: defaultSetup, revision: 1 }, 'push', new Date());

		await reopenApp();
		const data = await pageData<WorkoutData>(loadWorkout);
		const opened = openInProgress(storage(), storage().readWorkout()!, data);

		expect(opened).toBeInstanceOf(ActiveWorkout);
	});
});

describe('a workout that is done in order', () => {
	test('opens at the right set, and ends after its last one', async () => {
		startWorkout(storage(), { setup: defaultSetup, revision: 1 }, 'push', new Date());
		expect(storage().readWorkout()).not.toHaveProperty('exercises');
		const { exercises } = defaultSetup.programme.days.push;
		const setCount = exercises.reduce((sum, { sets }) => sum + sets, 0);
		const data = await pageData<WorkoutData>(loadWorkout);

		for (let done = 0; done < setCount; done++) {
			await reopenApp();
			const workout = new ActiveWorkout(storage(), storage().readWorkout()!, data, () => {});
			expect(workout.loggedSetCount).toBe(done);
			expect(workout.currentSet).toMatchObject({
				position: Math.floor(done / 3) + 1,
				setNumber: (done % 3) + 1
			});
			if (workout.needsStartingWeight) {
				workout.typedStartingWeight = '40';
				workout.giveStartingWeight();
			}
			vi.setSystemTime(Date.now() + MINUTE_MS);
			workout.changes.onDone();
			expect(workout.isFinished).toBe(done === setCount - 1);
		}

		expect(storage().readWorkout()).toBeUndefined();
	});
});

describe('the exercises and sets', () => {
	test('are all there at once, with warm-ups before working sets', async () => {
		const workout = await startDay();

		const programmed = defaultSetup.programme.days.push.exercises;
		expect(workout.exercises.map(({ exerciseId }) => exerciseId)).toEqual(
			programmed.map(({ exercise }) => exercise)
		);
		expect(workout.exercises.map(({ position }) => position)).toEqual([1, 2, 3, 4, 5]);
		for (const [index, { warmup, sets }] of programmed.entries()) {
			const warmupCount = warmup ? defaultSetup.warmups[warmup].length : 0;
			expect(workout.exercises[index].sets.map(({ type }) => type)).toEqual([
				...Array(warmupCount).fill('warmup'),
				...Array(sets).fill('working')
			]);
			expect(workout.exercises[index].workingSetCount).toBe(sets);
		}
	});

	test('start as to failure if the exercise is', async () => {
		const workout = await startDay('push', heavyDutyExampleSetup);

		expect(workingAt(workout, 1).map(({ type }) => type)).toEqual(['toFailure']);
	});

	test('start from the same target as the current screen', async () => {
		storeWorkout(1, '2026-12-29', Array(3).fill({ weightKg: 60, fullReps: 7 }));
		startWorkout(storage(), { setup: defaultSetup, revision: 1 }, 'push', new Date());
		const data = await pageData<WorkoutData>(loadWorkout);
		const inOrder = new ActiveWorkout(storage(), storage().readWorkout()!, data, () => {});
		const { targetWeight, aimReps, warmupSets } = inOrder.values;
		inOrder.finishEarly();

		const workout = await startDay();

		expect(exerciseAt(workout, 1).target).toEqual({ weight: targetWeight, reps: aimReps });
		for (const set of workingAt(workout, 1)) {
			expect(set).toMatchObject({ weight: targetWeight, fullReps: aimReps, partialReps: 0 });
		}
		expect(
			warmupsAt(workout, 1).map(({ weight, fullReps }) => ({ weight, reps: fullReps }))
		).toEqual(warmupSets);
		expect(warmupSets.length).toBeGreaterThan(0);
	});

	test('without a target, warm-ups follow the weight of the first working set', async () => {
		const workout = await startDay();
		const [first, second] = workingAt(workout, 1);
		expect(exerciseAt(workout, 1).target).toBeNull();
		expect([first, second]).toMatchObject(Array(2).fill({ weight: null, fullReps: 6 }));
		const steps = defaultSetup.warmups.barbell;
		expect(warmupsAt(workout, 1)).toMatchObject(
			steps.map(({ reps }) => ({ weight: null, fullReps: reps }))
		);

		workout.enter(first.id, { weight: 60 });

		const expected = workOutWarmupSets(
			defaultSetup.programme.days.push.exercises[0],
			defaultSetup.warmups,
			60,
			weightsOf(annsEquipment('barbell'))
		);
		expect(warmupsAt(workout, 1).map(({ weight }) => weight)).toEqual(
			expected.map(({ weight }) => weight)
		);
		expect(setWithId(workout, second.id).weight).toBeNull();
	});

	test('a warm-up is listed with no weight when there is no equipment to work it out from', async () => {
		for (const { id } of listEquipment(db, ann.id)) removeEquipment(db, ann.id, id);
		const workout = await startDay();
		workout.enter(workingAt(workout, 1)[0].id, { weight: 60 });

		expect(exerciseAt(workout, 1).equipmentName).toBeNull();
		expect(warmupsAt(workout, 1)).toMatchObject(
			defaultSetup.warmups.barbell.map(({ reps }) => ({ weight: null, fullReps: reps }))
		);
	});

	test("keep what's entered for each, after a reload, without changing another", async () => {
		const workout = await startDay();
		const [first, second, third] = workingAt(workout, 1);
		const [warmup] = warmupsAt(workout, 1);
		const values = { weight: 61.3, fullReps: 9, partialReps: 2, restPauseReps: 1 };
		workout.enter(second.id, values);
		workout.enter(warmup.id, { fullReps: 4 });
		workout.enter(third.id, { weight: null, fullReps: 3 });

		for (const page of [workout, await openWorkout()]) {
			expect(setWithId(page, second.id)).toMatchObject({ ...values, isDone: false });
			expect(setWithId(page, warmup.id)).toMatchObject({ weight: null, fullReps: 4 });
			expect(setWithId(page, third.id)).toMatchObject({ weight: null, fullReps: 3 });
			expect(setWithId(page, first.id)).toMatchObject({ weight: null, fullReps: 6 });
		}
	});

	test('a changed weight stays with its own set, done or not', async () => {
		storeWorkout(1, '2026-12-29');
		const workout = await startDay();
		const [first, second, third] = workingAt(workout, 1);
		workout.enter(third.id, { weight: 50 });
		workout.enter(second.id, { weight: 65, fullReps: 5 });
		expect(setWithId(workout, first.id).weight).toBe(60);

		markDone(workout, second.id);

		expect(setWithId(workout, first.id)).toMatchObject({ weight: 60, fullReps: 9 });
		expect(setWithId(workout, second.id)).toMatchObject({ weight: 65, fullReps: 5 });
		expect(setWithId(workout, third.id).weight).toBe(50);
	});

	test('a warm-up that is done does not change the weight of working sets', async () => {
		storeWorkout(1, '2026-12-29');
		const workout = await startDay();
		markDone(workout, warmupsAt(workout, 1)[0].id);

		expect(workingAt(workout, 1).map(({ weight }) => weight)).toEqual([60, 60, 60]);
	});

	test('in lb, keep the exact kg of the target', async () => {
		setWeightUnit(db, ann.id, 'lb');
		const weightKg = 135 * 0.45359237;
		storeWorkout(1, '2026-12-29', [{ weightKg: 61.123456 }]);
		const workout = await startDay();
		const [first, second] = workingAt(workout, 1);
		workout.enter(first.id, { weight: first.weight });
		markDone(workout, first.id);
		workout.enter(second.id, { weight: 135 });
		markDone(workout, second.id);
		await sending;

		const [done, typed] = history().at(-1)!.sets;
		expect(done.weightKg).toBe(61.123456);
		expect(typed.weightKg).toBe(weightKg);
	});
});

describe('last time', () => {
	const lastResults = (workout: OpenWorkout) =>
		workingAt(workout, 1).map(({ lastResult }) => lastResult);

	test('lines up with the last workout that had a working set, kind by kind', async () => {
		storeWorkout(1, '2026-12-27', [
			{ isWarmup: true, weightKg: 30, fullReps: 5 },
			{ weightKg: 60, fullReps: 8 },
			{ weightKg: 60, fullReps: 7, reachedFailure: true }
		]);
		// Only warm-ups, so it's passed over.
		storeWorkout(2, '2026-12-29', [{ isWarmup: true, weightKg: 35, fullReps: 3 }]);

		const workout = await startDay();

		expect(lastResults(workout)).toEqual([{ weight: 60, reps: 8 }, { weight: 60, reps: 7 }, null]);
		expect(warmupsAt(workout, 1).map(({ lastResult }) => lastResult)).toEqual(
			warmupsAt(workout, 1).map((_, index) => (index === 0 ? { weight: 30, reps: 5 } : null))
		);
	});

	test('includes a workout that is only on the device', async () => {
		const first = await startDay();
		loseConnection();
		const [set] = workingAt(first, 1);
		first.enter(set.id, { weight: 55, fullReps: 6 });
		markDone(first, set.id);
		first.finish();
		await sending;
		vi.setSystemTime(Date.now() + MINUTE_MS);

		const workout = await startDay();

		expect(lastResults(workout)[0]).toEqual({ weight: 55, reps: 6 });
	});

	test('fills a set that is not done with it, in the exact kg', async () => {
		setWeightUnit(db, ann.id, 'lb');
		storeWorkout(1, '2026-12-29', [{ weightKg: 61.123456, fullReps: 10 }]);
		const workout = await startDay();
		const [set] = workingAt(workout, 1);
		workout.enter(set.id, { weight: 10, fullReps: 2 });

		workout.useLastResult(set.id);

		expect(setWithId(workout, set.id)).toMatchObject({ isDone: false, fullReps: 10 });
		markDone(workout, set.id);
		await sending;
		expect(history().at(-1)!.sets).toMatchObject([{ weightKg: 61.123456, fullReps: 10 }]);
	});
});

describe('a starting weight', () => {
	test('fills the working sets and works out the warm-ups, and is kept', async () => {
		const workout = await startDay();
		const { key } = exerciseAt(workout, 1);
		workout.typeStartingWeight(key, '60');
		expect((await openWorkout()).exercises[0].typedStartingWeight).toBe('60');

		const page = await openWorkout();
		expect(page.giveStartingWeight(key)).toBe(true);

		const expected = workOutWarmupSets(
			defaultSetup.programme.days.push.exercises[0],
			defaultSetup.warmups,
			60,
			weightsOf(annsEquipment('barbell'))
		);
		for (const shown of [page, await openWorkout()]) {
			expect(exerciseAt(shown, 1).target).toEqual({ weight: 60, reps: 6 });
			expect(workingAt(shown, 1).map(({ weight }) => weight)).toEqual([60, 60, 60]);
			expect(warmupsAt(shown, 1).map(({ weight }) => weight)).toEqual(
				expected.map(({ weight }) => weight)
			);
		}
	});

	test('is refused if it is not a weight', async () => {
		const workout = await startDay();
		const { key } = exerciseAt(workout, 1);
		workout.typeStartingWeight(key, 'heavy');

		expect(workout.giveStartingWeight(key)).toBe(false);
		expect(workout.problem).toContain('Enter a weight');
		expect(exerciseAt(workout, 1).target).toBeNull();
	});
});

describe('the next weights for a set', () => {
	const stepsOf = (workout: OpenWorkout, setId: string) => {
		const { weight, nextWeightDown, nextWeightUp } = setWithId(workout, setId);
		return [nextWeightDown, weight, nextWeightUp];
	};
	const changeBarbell = (listKg: number[]) =>
		changeEquipment(db, ann.id, annsEquipment('barbell').id, { weights: { listKg } });

	test('go across uneven gaps, and stop at the lightest and heaviest', async () => {
		changeBarbell([20, 30, 32.5, 50]);
		storeWorkout(1, '2026-12-29', [{ weightKg: 30 }]);
		const workout = await startDay();
		const [set] = workingAt(workout, 1);
		expect(stepsOf(workout, set.id)).toEqual([20, 30, 32.5]);

		workout.enter(set.id, { weight: 32.5 });
		expect(stepsOf(workout, set.id)).toEqual([30, 32.5, 50]);
		workout.enter(set.id, { weight: 50 });
		expect(stepsOf(workout, set.id)).toEqual([32.5, 50, null]);
		workout.enter(set.id, { weight: 20 });
		expect(stepsOf(workout, set.id)).toEqual([null, 20, 30]);
		// A weight that the equipment doesn't have is between two that it does.
		workout.enter(set.id, { weight: 41 });
		expect(stepsOf(workout, set.id)).toEqual([32.5, 41, 50]);
	});

	test('with no weight entered, go up to the target, or nowhere without one', async () => {
		storeWorkout(1, '2026-12-29', [{ weightKg: 60 }]);
		const workout = await startDay();
		const [withTarget] = workingAt(workout, 1);
		const [withoutTarget] = workingAt(workout, 2);
		const { target } = exerciseAt(workout, 1);
		workout.enter(withTarget.id, { weight: null });

		expect(stepsOf(workout, withTarget.id)).toEqual([null, null, target!.weight]);
		expect(stepsOf(workout, withoutTarget.id)).toEqual([null, null, null]);
	});

	test('in lb, each press reaches the next weight, and keeps its exact kg', async () => {
		setWeightUnit(db, ann.id, 'lb');
		changeBarbell([20, 22.5, 30, 45]);
		storeWorkout(1, '2026-12-29', [{ weightKg: 20 }]);
		const workout = await startDay();
		const [set] = workingAt(workout, 1);
		workout.enter(set.id, { weight: 44.09 });

		const pressed = [];
		for (let press = 0; press < 3; press++) {
			const { nextWeightUp } = setWithId(workout, set.id);
			workout.enter(set.id, { weight: nextWeightUp });
			pressed.push(setWithId(workout, set.id).weight);
		}

		expect(pressed).toEqual([49.6, 66.14, 99.21]);
		markDone(workout, set.id);
		await sending;
		expect(storedSets().at(-1)!.weightKg).toBe(45);
	});

	test("are the weights of the set's own equipment, when it isn't the exercise's", async () => {
		setWeightUnit(db, ann.id, 'lb');
		const [barbell, machine] = ['barbell', 'machine'].map((type) => annsEquipment(type).id);
		changeBarbell([20, 60, 61, 70]);
		storeWorkout(1, '2026-12-28', [{ equipment: machine, weightKg: 45 }]);
		storeWorkout(2, '2026-12-29', [{ equipment: barbell, weightKg: 60 }]);
		const workout = await startDay();
		const [set] = workingAt(workout, 1);
		workout.enter(set.id, { weight: 132.28 });
		markDone(workout, set.id);
		workout.useEquipment(exerciseAt(workout, 1).key, machine);
		await sending;
		undo(workout, set.id);

		expect(setWithId(workout, set.id).equipmentId).toBe(barbell);
		expect(stepsOf(workout, set.id)).toEqual([44.09, 132.28, 134.48]);
		workout.enter(set.id, { weight: 134.48 });
		markDone(workout, set.id);
		await sending;
		expect(storedSets().at(-1)).toMatchObject({ equipment: barbell, weightKg: 61 });
	});
});

describe('the one-page screen', () => {
	async function openOnePage() {
		await reopenApp();
		const data = await pageData<WorkoutData>(loadWorkout);
		return new OnePageWorkout(storage(), storage().readWorkout()!, data, () => {});
	}

	function pickEquipment(page: OnePageWorkout, key: string, equipmentId: string) {
		page.showPanel({ kind: 'equipment', key });
		page.useEquipment(equipmentId);
	}

	test('asks for a starting weight on equipment with no history, even after a set is ticked', async () => {
		storeWorkout(1, '2026-12-29', [{ weightKg: 60 }]);
		await startDay();
		const page = await openOnePage();
		const bench = () => page.exercises[0];
		const workingRows = () => bench().rows.filter(({ type }) => type === 'working');
		expect(bench().startingWeight).toBeNull();
		page.toggleDone(workingRows()[0].id);

		pickEquipment(page, bench().key, annsEquipment('machine').id);

		expect(bench().targetReason).toBe('No target yet');
		expect(bench().startingWeight).not.toBeNull();
		page.typeStartingWeight(bench().key, '40');
		page.giveStartingWeight(bench().key);
		expect(bench().startingWeight).toBeNull();
		expect(workingRows().map(({ weight, isDone }) => [weight, isDone])).toEqual([
			['60', true],
			['40', false],
			['40', false]
		]);
	});

	test('asks for a starting weight only while sets are left', async () => {
		await startDay();
		const page = await openOnePage();
		const bench = () => page.exercises[0];
		for (const { id } of bench().rows) {
			expect(bench().startingWeight).not.toBeNull();
			page.typeWeight(id, '60');
			page.toggleDone(id);
		}
		expect(bench().startingWeight).toBeNull();

		page.addSet(bench().key);

		expect(bench().startingWeight).not.toBeNull();
	});

	describe('the load picture', () => {
		/** The weight the picture is for and the plates on each side of the bar, both in kg. */
		function loadOf({ load }: ExerciseBlock) {
			if (!load) return null;
			const { weightKg, platesPerSide } = load;
			return 'cannotBeMade' in platesPerSide
				? { weightKg, cannotBeMade: true }
				: { weightKg, platesKg: platesPerSide.platesPerSideKg };
		}

		/** The bench press, which starts at 60 kg with three warm-ups. */
		async function openBench() {
			storeWorkout(1, '2026-12-29', [{ weightKg: 60 }]);
			await startDay();
			const page = await openOnePage();
			const bench = () => page.exercises[0];
			const idOf = (type: SetType, index: number) =>
				bench().rows.filter((row) => row.type === type)[index].id;
			return { page, bench, idOf };
		}

		test('is for the first set that is not ticked, and moves with ticks', async () => {
			const { page, bench, idOf } = await openBench();
			const [first, second] = bench().rows;
			expect(first.type).toBe('warmup');
			expect(loadOf(bench())).toEqual({ weightKg: 30, platesKg: [5] });

			page.toggleDone(first.id);
			expect(loadOf(bench())?.weightKg).toBe(Number(second.weight));
			page.toggleDone(first.id);
			expect(loadOf(bench())?.weightKg).toBe(30);

			for (const { id } of bench().rows.slice(0, -1)) page.toggleDone(id);
			page.typeWeight(idOf('working', 2), '100');
			page.toggleDone(idOf('working', 2));
			expect(loadOf(bench())).toEqual({ weightKg: 100, platesKg: [25, 15] });
		});

		test("follows the next set's weight, and no other set's", async () => {
			const { page, bench, idOf } = await openBench();

			page.typeWeight(idOf('working', 1), '100');
			expect(loadOf(bench())?.weightKg).toBe(30);

			page.typeWeight(idOf('warmup', 0), '20');
			expect(loadOf(bench())).toEqual({ weightKg: 20, platesKg: [] });
		});

		test('says when the plates cannot make the weight, and goes when there is no weight', async () => {
			const { page, bench, idOf } = await openBench();
			const next = idOf('warmup', 0);

			page.typeWeight(next, '31');
			expect(loadOf(bench())).toEqual({ weightKg: 31, cannotBeMade: true });

			for (const text of ['', 'heavy', '-5', '100000']) {
				page.typeWeight(next, text);
				expect(loadOf(bench()), text).toBeNull();
			}
		});

		test('is only for a barbell, and follows the equipment picked', async () => {
			const { page, bench } = await openBench();
			const dumbbellPress = page.exercises[1];
			expect(dumbbellPress.equipmentName).not.toBe('Barbell');
			expect(dumbbellPress.load).toBeNull();

			for (const type of ['dumbbell', 'machine', 'cable']) {
				pickEquipment(page, bench().key, annsEquipment(type).id);
				page.typeStartingWeight(bench().key, '40');
				page.giveStartingWeight(bench().key);
				expect(bench().load, type).toBeNull();
			}

			pickEquipment(page, bench().key, annsEquipment('barbell').id);
			expect(loadOf(bench())?.weightKg).toBe(30);
		});
	});

	test("moves reps by 1 from the panel's stepper, and not below 0", async () => {
		await startDay();
		const page = await openOnePage();
		const row = () => page.exercises[0].rows[0];
		page.setReps(row().id, 1);
		expect(row().repsStepper).toEqual({ value: 1, nextDown: 0, nextUp: 2 });

		page.setReps(row().id, 0);
		expect(row().repsStepper).toEqual({ value: 0, nextDown: null, nextUp: 1 });
	});

	test('marks a set with its type or number, and counts to-failure sets but not warm-ups', async () => {
		await startDay();
		const page = await openOnePage();
		const index = page.exercises.findIndex(({ rows }) =>
			rows.every(({ type }) => type === 'working')
		);
		const exercise = () => page.exercises[index];
		expect(exercise().rows).toHaveLength(3);
		const [first, , third] = exercise().rows;
		page.showPanel({ kind: 'set', setId: first.id });
		page.chooseType('warmup');
		page.showPanel({ kind: 'set', setId: third.id });
		page.chooseType('toFailure');
		page.addSet(exercise().key);

		const { name, rows } = exercise();
		expect(rows.map((row) => [row.badge, row.name])).toEqual([
			['W', `${name}, warm-up 1`],
			['1', `${name}, set 1`],
			['F', `${name}, set 2`],
			['3', `${name}, set 3`]
		]);
	});
});

describe('the reason for the target on the one-page screen', () => {
	async function openBench() {
		await reopenApp();
		const data = await pageData<WorkoutData>(loadWorkout);
		const page = new OnePageWorkout(storage(), storage().readWorkout()!, data, () => {});
		return () => page.exercises[0];
	}

	test('has the target and what was done last time', async () => {
		storeWorkout(1, '2026-12-29', Array(3).fill({ weightKg: 60, fullReps: 10 }));
		await startDay();
		const bench = await openBench();

		expect(bench().targetReason).toBe('Aim for 62.5 kg × 6. You got 60 kg × 10 last time.');
		const row = bench().rows.find(({ type }) => type === 'working')!;
		expect(row).toMatchObject({ lastResult: '60 kg × 10', lastResultWithoutUnit: '60 × 10' });
	});

	test('has only the target without a last result, and says when there is no target', async () => {
		await startDay();
		await reopenApp();
		const data = await pageData<WorkoutData>(loadWorkout);
		const page = new OnePageWorkout(storage(), storage().readWorkout()!, data, () => {});
		const bench = () => page.exercises[0];
		expect(bench().targetReason).toBe('No target yet');

		page.typeStartingWeight(bench().key, '60');
		page.giveStartingWeight(bench().key);

		expect(bench().targetReason).toBe('Aim for 60 kg × 6.');
	});
});

describe("an exercise's note and flag message", () => {
	const SETUP_WITH_NOTE = structuredClone(defaultSetup);
	SETUP_WITH_NOTE.programme.days.push.exercises[0].note = 'Seat height 5';

	test('are there for the exercise they are about, and not for one swapped in', async () => {
		// Every set reached the top of the range, which the setup's rule flags.
		storeWorkout(1, '2026-12-29', Array(3).fill({ weightKg: 60, fullReps: 10 }));
		const workout = await startDay('push', SETUP_WITH_NOTE);

		expect(exerciseAt(workout, 1)).toMatchObject({
			note: 'Seat height 5',
			target: { weight: 62.5, reps: 6 },
			flagMessage:
				'You reached the top of the rep range on Barbell Bench Press. Move up to 62.5 kg.'
		});
		expect(exerciseAt(workout, 2)).toMatchObject({ note: null, flagMessage: null });

		workout.swapExercise(exerciseAt(workout, 1).key, MACHINE_PRESS);

		expect(exerciseAt(workout, 1)).toMatchObject({
			exerciseId: MACHINE_PRESS,
			note: null,
			flagMessage: null
		});
	});

	test('there is no flag message when the rule behind the target has no flag', async () => {
		storeWorkout(1, '2026-12-29', Array(3).fill({ weightKg: 60, fullReps: 8 }));
		const workout = await startDay();

		expect(exerciseAt(workout, 1)).toMatchObject({ target: { weight: 60 }, flagMessage: null });
	});
});

describe('done and undone', () => {
	test('works in any order, and only for the set that is chosen', async () => {
		storeWorkout(1, '2026-12-29');
		const workout = await startDay();
		const chosen = [
			workingAt(workout, 3)[1],
			workingAt(workout, 1)[2],
			warmupsAt(workout, 1)[1]
		].map(({ id }) => id);
		workout.enter(chosen[0], { weight: 20 });
		for (const id of chosen) markDone(workout, id);
		const values = { weight: 20, fullReps: 11, partialReps: 1, restPauseReps: 2 };
		workout.enter(chosen[0], values);
		undo(workout, chosen[0]);

		for (const page of [workout, await openWorkout()]) {
			expect(chosen.map((id) => setWithId(page, id).isDone)).toEqual([false, true, true]);
			expect(setWithId(page, chosen[0])).toMatchObject(values);
			expect(page.exercises.reduce((sum, { doneSetCount }) => sum + doneSetCount, 0)).toBe(2);
		}
		await sending;
		expect(
			history()
				.at(-1)!
				.sets.map(({ id }) => id)
		).toEqual(chosen.slice(1));
	});

	test('saves the set on the device before any request', async () => {
		const workout = await startDay();
		const [set] = workingAt(workout, 1);
		workout.enter(set.id, { weight: 60 });
		let heldAtFirstRequest: string | undefined;
		beforeRequest = () => {
			heldAtFirstRequest ??= [...localEntries.values()].join('\n');
		};
		markDone(workout, set.id);
		await sending;

		expect(heldAtFirstRequest).toContain(set.id);
		expect(storedSets()).toMatchObject([
			{ id: set.id, exercise: BENCH, position: 1, weightKg: 60, setupRevision: 2 }
		]);
	});

	test('a set that is missing something is not done, and the model says what', async () => {
		const workout = await startDay();
		const [set] = workingAt(workout, 1);
		markDone(workout, set.id);
		expect(workout.problem).toBe('Enter a weight from 0 to 2000 kg.');

		workout.enter(set.id, { weight: 60, fullReps: 1.5 });
		markDone(workout, set.id);
		expect(workout.problem).toContain('Enter your reps');
		expect(setWithId(workout, set.id)).toMatchObject({ isDone: false, weight: 60, fullReps: 1.5 });
		await sending;
		expect(sentPaths).toEqual([]);
	});

	test('a set the device cannot save is not done', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const workout = await startDay();
		const [set] = workingAt(workout, 1);
		workout.enter(set.id, { weight: 60 });
		const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
			throw new DOMException('Full', 'QuotaExceededError');
		});
		markDone(workout, set.id);
		expect(workout.problem).toContain("couldn't save the set");
		expect(setWithId(workout, set.id)).toMatchObject({ isDone: false, weight: 60 });

		full.mockRestore();
		markDone(workout, set.id);
		expect(workout.problem).toBeNull();
		vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
			throw new DOMException('Full', 'QuotaExceededError');
		});
		undo(workout, set.id);
		expect(workout.problem).toContain("couldn't undo the set");
		workout.removeExercise(exerciseAt(workout, 1).key);
		expect(workout.problem).toContain("couldn't remove the sets");
		expect(setWithId(workout, set.id).isDone).toBe(true);
	});

	/** Does three sets out of order, and returns the one done second. */
	function doThreeSets(workout: OpenWorkout) {
		const ids = [workingAt(workout, 2)[1], workingAt(workout, 1)[2], workingAt(workout, 1)[0]].map(
			({ id }) => id
		);
		for (const id of ids) {
			workout.enter(id, { weight: 50 });
			markDone(workout, id);
		}
		return { ids, second: ids[1] };
	}

	function undoAndDoAgain(workout: OpenWorkout, setId: string) {
		// The clock doesn't move, because both can happen in the same millisecond.
		workout.undo(setId);
		expect(setWithId(workout, setId)).toMatchObject({ isDone: false, weight: 50 });
		workout.enter(setId, { weight: 55, fullReps: 4 });
		workout.markDone(setId);
		expect(setWithId(workout, setId)).toMatchObject({ isDone: true, weight: 55 });
	}

	async function expectFinalSetsOnServer(ids: string[], second: string) {
		await sending;
		await workoutsSaved();
		expect(
			storedSets()
				.map(({ id }) => id)
				.sort()
		).toEqual(ids.toSorted());
		expect(storedSets().find(({ id }) => id === second)).toMatchObject({
			weightKg: 55,
			fullReps: 4
		});
		const reopened = await openWorkout();
		expect(reopened.unsentSetCount).toBe(0);
		expect(ids.map((id) => setWithId(reopened, id).isDone)).toEqual([true, true, true]);
		expect(setWithId(reopened, second)).toMatchObject({ weight: 55, fullReps: 4 });
	}

	test('a set that was never sent is on the server once when it is done again', async () => {
		loseConnection();
		const workout = await startDay();
		const { ids, second } = doThreeSets(workout);
		await sending;
		undoAndDoAgain(workout, second);
		await sending;
		expect(storedSets()).toEqual([]);

		reconnect();
		await sendWaitingSets(storage(), connection);
		await expectFinalSetsOnServer(ids, second);
	});

	test.each(['before the server has it', 'after the server has it'])(
		'a set that is being sent is on the server once when it is done again, %s',
		async (moment) => {
			const workout = await startDay();
			loseConnection();
			const { ids, second } = doThreeSets(workout);
			await sending;
			let setsSent = 0;
			let undoneDuringSend = false;
			const redoDuringSecondSet = () => {
				undoneDuringSend = true;
				undoAndDoAgain(workout, second);
			};
			beforeRequest = (path) => {
				if (path === '/api/v1/sets' && ++setsSent === 2 && moment.startsWith('before')) {
					redoDuringSecondSet();
				}
			};
			const answer = routes['/api/v1/sets'];
			routes['/api/v1/sets'] = async (event) => {
				const reply = await answer(event);
				if (setsSent === 2 && !undoneDuringSend) redoDuringSecondSet();
				return reply;
			};

			await sendWaitingSets(storage(), connection);
			routes['/api/v1/sets'] = answer;

			expect(undoneDuringSend).toBe(true);
			await expectFinalSetsOnServer(ids, second);
		}
	);

	test('a set undone just as its sending starts is still saved when it is done again', async () => {
		const workout = await startDay();
		loseConnection();
		const { ids, second } = doThreeSets(workout);
		await sending;
		reconnect();
		const original = WorkoutStorage.prototype.startSending;
		let isRedone = false;
		vi.spyOn(WorkoutStorage.prototype, 'startSending').mockImplementation(function (
			this: WorkoutStorage,
			id: string
		) {
			const starting = original.call(this, id);
			if (id === second && !isRedone) {
				isRedone = true;
				undoAndDoAgain(workout, second);
			}
			return starting;
		});

		await sendWaitingSets(storage(), connection);

		expect(isRedone).toBe(true);
		await expectFinalSetsOnServer(ids, second);
	});

	test('a set that was confirmed is on the server once when it is done again', async () => {
		const workout = await startDay();
		const { ids, second } = doThreeSets(workout);
		await sending;
		expect(storedSets()).toHaveLength(3);

		undoAndDoAgain(workout, second);
		await expectFinalSetsOnServer(ids, second);
	});

	test('a confirmed set that was undone can be done after a reload', async () => {
		let workout = await startDay();
		const { ids, second } = doThreeSets(workout);
		await sending;
		undo(workout, second);
		await sending;
		expect(storedSets()).toHaveLength(2);

		workout = await openWorkout();
		workout.enter(second, { weight: 55, fullReps: 4 });
		markDone(workout, second);
		await expectFinalSetsOnServer(ids, second);
	});
});

describe('changing a set', () => {
	test.each([
		['warmup', { isWarmup: true, reachedFailure: false }],
		['working', { isWarmup: false, reachedFailure: false }],
		['toFailure', { isWarmup: false, reachedFailure: true }]
	] as const)('saves a set of the type %s', async (type, saved) => {
		const workout = await startDay();
		const [first, second] = workingAt(workout, 1);
		for (const { id } of [first, second]) workout.enter(id, { weight: 60 });
		workout.setType(first.id, type);
		markDone(workout, first.id);
		markDone(workout, second.id);
		workout.setType(second.id, type);
		await sending;

		expect(storedSets()).toMatchObject([saved, saved]);
		expect(exerciseAt(workout, 1).workingSetCount).toBe(type === 'warmup' ? 1 : 3);
		expect(setWithId(await openWorkout(), second.id).type).toBe(type);
	});

	test('a done set is changed by an edit, and keeps the time it was done', async () => {
		const workout = await startDay();
		const [set] = workingAt(workout, 1);
		workout.enter(set.id, { weight: 60 });
		markDone(workout, set.id);
		await sending;
		const [before] = storedSets();
		vi.setSystemTime(Date.now() + MINUTE_MS);
		workout.enter(set.id, { weight: 62.5, partialReps: 3 });
		await sending;
		workout.setType(set.id, 'toFailure');
		await sending;

		expect(storedSets()).toEqual([
			{ ...before, weightKg: 62.5, partialReps: 3, reachedFailure: true }
		]);
		expect(sentPaths.filter((path) => path === '/api/v1/sets/edits')).toHaveLength(2);
	});

	test('a done set keeps its last good values until what is entered can be saved', async () => {
		let workout = await startDay();
		const [set] = workingAt(workout, 1);
		workout.enter(set.id, { weight: 60 });
		markDone(workout, set.id);
		workout.enter(set.id, { weight: null });
		await sending;

		expect(workout.problem).toContain('Enter a weight');
		expect(storedSets()).toMatchObject([{ weightKg: 60 }]);
		workout = await openWorkout();
		expect(setWithId(workout, set.id)).toMatchObject({ isDone: true, weight: null });
		workout.enter(set.id, { weight: 70 });
		await sending;
		expect(workout.problem).toBeNull();
		expect(storedSets()).toMatchObject([{ weightKg: 70 }]);
	});
});

describe('changing the exercises', () => {
	test('sets are added and removed, and removing a done one takes it out of history', async () => {
		let workout = await startDay();
		const { key } = exerciseAt(workout, 1);
		workout.addSet(key);
		const sets = workingAt(workout, 1);
		expect(sets).toHaveLength(4);
		for (const { id } of [sets[3], sets[0]]) {
			workout.enter(id, { weight: 60 });
			markDone(workout, id);
		}
		await sending;
		workout.removeSet(sets[0].id);
		workout.removeSet(sets[1].id);
		await sending;

		expect(storedSets().map(({ id }) => id)).toEqual([sets[3].id]);
		workout = await openWorkout();
		expect(workingAt(workout, 1).map(({ id }) => id)).toEqual([sets[2].id, sets[3].id]);
	});

	test('an added set is to failure if the exercise is', async () => {
		const workout = await startDay('push', heavyDutyExampleSetup);
		workout.addSet(exerciseAt(workout, 1).key);

		expect(workingAt(workout, 1).map(({ type }) => type)).toEqual(['toFailure', 'toFailure']);
	});

	test('removing an exercise removes its done sets, and no place shifts or is used again', async () => {
		let workout = await startDay();
		for (const position of [2, 5]) {
			const [set] = workingAt(workout, position);
			workout.enter(set.id, { weight: 20 });
			markDone(workout, set.id);
		}
		await sending;
		expect(exerciseAt(workout, 2).doneSetCount).toBe(1);
		expect(exerciseAt(workout, 3).doneSetCount).toBe(0);
		workout.removeExercise(exerciseAt(workout, 2).key);
		workout.removeExercise(exerciseAt(workout, 5).key);
		await sending;
		expect(storedSets()).toEqual([]);

		workout = await openWorkout();
		workout.addExercise(MACHINE_PRESS);
		expect(workout.exercises.map(({ position }) => position)).toEqual([1, 3, 4, 6]);
	});

	test('an added exercise uses its entry in the setup, or else what the setup uses most', async () => {
		const workout = await startDay();
		workout.addExercise('standing-calf-raise');
		workout.addExercise(MACHINE_PRESS);

		expect(exerciseAt(workout, 6)).toMatchObject({ repRange: [10, 15], workingSetCount: 4 });
		expect(exerciseAt(workout, 7)).toMatchObject({ workingSetCount: 3, doneSetCount: 0 });
		expect(warmupsAt(workout, 7)).toEqual([]);
	});

	test('a swapped-in exercise takes the sets that are left, and those done stay', async () => {
		let workout = await startDay();
		const [first, second, third] = workingAt(workout, 1);
		workout.enter(first.id, { weight: 60 });
		markDone(workout, first.id);
		workout.enter(second.id, { weight: 65, fullReps: 3 });
		const warmupCount = warmupsAt(workout, 1).length;
		workout.swapExercise(exerciseAt(workout, 1).key, MACHINE_PRESS);

		workout = await openWorkout();
		const [bench, machine] = workout.exercises.filter(({ position }) => position === 1);
		expect(bench).toMatchObject({ exerciseId: BENCH, doneSetCount: 1, sets: [{ id: first.id }] });
		expect(machine).toMatchObject({
			exerciseId: MACHINE_PRESS,
			repRange: bench.repRange,
			workingSetCount: 2
		});
		expect(machine.sets).toHaveLength(warmupCount + 2);
		expect(setWithId(workout, second.id)).toMatchObject({ weight: null, fullReps: 6 });

		workout.enter(third.id, { weight: 30 });
		markDone(workout, third.id);
		await sending;
		expect(storedSets().map(({ exercise, position }) => [exercise, position])).toEqual([
			[BENCH, 1],
			[MACHINE_PRESS, 1]
		]);

		// Swapping back puts the sets that are left with those already done.
		workout.swapExercise(machine.key, BENCH);
		expect(
			workout.exercises
				.filter(({ position }) => position === 1)
				.map(({ exerciseId, workingSetCount }) => [exerciseId, workingSetCount])
		).toEqual([
			[BENCH, 2],
			[MACHINE_PRESS, 1]
		]);
	});

	test('a set that was undone can be done as the exercise swapped in', async () => {
		const workout = await startDay();
		const [set] = workingAt(workout, 1);
		workout.enter(set.id, { weight: 60 });
		markDone(workout, set.id);
		await sending;
		undo(workout, set.id);
		workout.swapExercise(exerciseAt(workout, 1).key, MACHINE_PRESS);
		workout.enter(set.id, { weight: 30 });
		markDone(workout, set.id);
		await sending;

		expect(storedSets()).toMatchObject([
			{ exercise: MACHINE_PRESS, equipment: annsEquipment('machine').id, weightKg: 30 }
		]);
	});

	test('picked equipment gives its own target, and done sets keep theirs', async () => {
		const [barbell, machine] = ['barbell', 'machine'].map((type) => annsEquipment(type).id);
		storeWorkout(1, '2026-12-28', [{ equipment: machine, weightKg: 45 }]);
		storeWorkout(2, '2026-12-29', [{ equipment: barbell, weightKg: 60 }]);
		let workout = await startDay();
		const [first, second, third] = workingAt(workout, 1);
		markDone(workout, first.id);
		markDone(workout, second.id);
		workout.enter(third.id, { weight: 70 });
		workout.useEquipment(exerciseAt(workout, 1).key, machine);

		workout = await openWorkout();
		expect(exerciseAt(workout, 1)).toMatchObject({ equipmentId: machine, target: { weight: 45 } });
		expect(setWithId(workout, third.id)).toMatchObject({ weight: 45, equipmentId: machine });
		expect(setWithId(workout, first.id)).toMatchObject({ weight: 60, equipmentId: barbell });

		// It was done on the barbell, so its weight only makes sense there.
		undo(workout, second.id);
		expect(setWithId(workout, second.id)).toMatchObject({ weight: 60, equipmentId: barbell });
		markDone(workout, second.id);
		markDone(workout, third.id);
		await sending;
		expect(
			history()
				.at(-1)!
				.sets.map(({ equipment, weightKg }) => [equipment, weightKg])
		).toEqual([
			[barbell, 60],
			[barbell, 60],
			[machine, 45]
		]);
	});

	test("nothing changes the workout's copy of the setup", async () => {
		const workout = await startDay();
		workout.addSet(exerciseAt(workout, 1).key);
		workout.removeSet(workingAt(workout, 2)[0].id);
		workout.removeExercise(exerciseAt(workout, 3).key);
		workout.addExercise(MACHINE_PRESS);
		workout.swapExercise(exerciseAt(workout, 4).key, 'dumbbell-curl');
		workout.useEquipment(exerciseAt(workout, 1).key, annsEquipment('machine').id);
		await reopenApp();

		expect(storage().readWorkout()!.setup).toEqual(defaultSetup);
		expect(storage().readWorkout()!.revision).toBe(2);
	});
});

describe('reloading', () => {
	/** As if the page closed before the workout was saved, but after its sets were. */
	async function loseChangesToWorkout(before: WorkoutInProgress) {
		await sending;
		storage().saveWorkout(before);
		return openWorkout();
	}

	const savedWorkout = () => structuredClone(storage().readWorkout()!);

	test('a done set is done, even if the workout was not saved after it', async () => {
		const workout = await startDay();
		const before = savedWorkout();
		const [set] = workingAt(workout, 1);
		workout.enter(set.id, { weight: 60 });
		markDone(workout, set.id);

		const reopened = await loseChangesToWorkout(before);
		expect(setWithId(reopened, set.id)).toMatchObject({ isDone: true, weight: 60 });
		expect(workingAt(reopened, 1)).toHaveLength(3);
	});

	test('sets of an exercise, set or swap that was not saved are listed', async () => {
		const workout = await startDay();
		const before = savedWorkout();
		workout.addSet(exerciseAt(workout, 2).key);
		workout.addExercise('leg-press');
		const swapped = workingAt(workout, 1)[1].id;
		workout.swapExercise(exerciseAt(workout, 1).key, MACHINE_PRESS);
		const ids = [workingAt(workout, 2)[3].id, workingAt(workout, 6)[0].id, swapped];
		for (const id of ids) {
			workout.enter(id, { weight: 20 });
			markDone(workout, id);
		}

		const reopened = await loseChangesToWorkout(before);
		expect(ids.map((id) => setWithId(reopened, id).isDone)).toEqual([true, true, true]);
		expect(exerciseAt(reopened, 6)).toMatchObject({ exerciseId: 'leg-press', doneSetCount: 1 });
		expect(
			reopened.exercises
				.filter(({ position }) => position === 1)
				.map(({ exerciseId, workingSetCount }) => [exerciseId, workingSetCount])
		).toEqual([
			[BENCH, 2],
			[MACHINE_PRESS, 1]
		]);

		// It can be undone like any other, and isn't lost.
		undo(reopened, ids[1]);
		expect(setWithId(reopened, ids[1])).toMatchObject({ isDone: false, weight: 20 });
	});

	test('a set that was undone without the workout being saved can be done again', async () => {
		const workout = await startDay();
		const [set] = workingAt(workout, 1);
		workout.enter(set.id, { weight: 60 });
		markDone(workout, set.id);
		await sending;
		const before = savedWorkout();
		undo(workout, set.id);

		const reopened = await loseChangesToWorkout(before);
		expect(setWithId(reopened, set.id)).toMatchObject({ isDone: false, weight: 60 });
		markDone(reopened, set.id);
		await sending;
		expect(storedSets()).toMatchObject([{ id: set.id, weightKg: 60 }]);
	});

	test('a change made in another tab shows after a refresh', async () => {
		const tab = await startDay();
		stopListening();
		const other = openWithoutReload(await pageData<WorkoutData>(loadWorkout));
		const [set, next] = workingAt(other, 1);
		other.enter(set.id, { weight: 60 });
		markDone(other, set.id);
		other.enter(next.id, { fullReps: 12 });
		other.addExercise(MACHINE_PRESS);
		tab.refresh();

		expect(tab.exercises).toEqual(other.exercises);
		other.finish();
		tab.refresh();
		expect(tab.isFinished).toBe(true);
	});
});

describe('a change whose page closes before IndexedDB has it', () => {
	const KEPT_KEY = 'ironaut-workouts/1/unsaved-workout';

	beforeEach(() => expect(ann.id).toBe(1));

	const enteredReps = (workout: WorkoutInProgress | undefined) =>
		workout?.exercises?.[0].sets.at(-1)?.entered?.fullReps;
	const readSavedWorkout = async () =>
		(await readPrivateData()).entries.get('workout-in-progress') as WorkoutInProgress | undefined;

	/** Starts Push with 5 reps saved, and leaves a change to 9 behind in localStorage only. */
	async function leaveUnsavedChange() {
		const workout = await startDay();
		const lastSet = workingAt(workout, 1).at(-1)!;
		workout.enter(lastSet.id, { fullReps: 9 });
		const kept = localEntries.get(KEPT_KEY)!;
		workout.enter(lastSet.id, { fullReps: 5 });
		await workoutsSaved();
		localEntries.set(KEPT_KEY, kept);
		return workout;
	}

	test('is put back and saved when the app opens', async () => {
		await leaveUnsavedChange();
		expect(enteredReps(await readSavedWorkout())).toBe(5);

		await loadWorkouts();
		expect(enteredReps(storage().readWorkout())).toBe(9);
		await workoutsSaved();
		expect(enteredReps(await readSavedWorkout())).toBe(9);
		expect(localEntries.has(KEPT_KEY)).toBe(false);
	});

	test('stays in localStorage while it is being saved, even as older ones finish', async () => {
		const workout = await startDay();
		const lastSet = workingAt(workout, 1).at(-1)!;
		/** Whether localStorage had the last change as IndexedDB was given each one. */
		const wasLastChangeKept: boolean[] = [];
		const put = IDBObjectStore.prototype.put;
		vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
			this: IDBObjectStore,
			value,
			key
		) {
			const kept = JSON.parse(localEntries.get(KEPT_KEY) ?? '{}');
			wasLastChangeKept.push(enteredReps(kept.workout) === 7);
			return put.call(this, value, key);
		});

		for (const fullReps of [5, 6, 7]) workout.enter(lastSet.id, { fullReps });
		await workoutsSaved();

		expect(wasLastChangeKept).toEqual([true, true, true]);
		expect(enteredReps(await readSavedWorkout())).toBe(7);
		expect(localEntries.has(KEPT_KEY)).toBe(false);
	});

	test.each([
		['was finished', (workout: OpenWorkout) => workout.finish()],
		[
			'was finished and another was started',
			(workout: OpenWorkout) => {
				workout.finish();
				startOpenWorkout(storage(), { setup: defaultSetup, revision: 2 }, 'pull', new Date());
			}
		],
		[
			'was cleared',
			async () => {
				const clearedAt = new Date(Date.now() + MINUTE_MS).toISOString();
				await writePrivateData(await readOwner(), (store) =>
					store.put(clearedAt, 'workouts-cleared-at')
				);
			}
		]
	])('is deleted when the app opens if its workout %s', async (_, endWorkout) => {
		const workout = await leaveUnsavedChange();
		const kept = localEntries.get(KEPT_KEY)!;
		await endWorkout(workout);
		await workoutsSaved();
		const savedBefore = await readSavedWorkout();
		localEntries.set(KEPT_KEY, kept);

		await loadWorkouts();
		expect(localEntries.has(KEPT_KEY)).toBe(false);
		expect(storage().readWorkout()?.session.setupDay).not.toBe('push');
		await workoutsSaved();
		expect(await readSavedWorkout()).toEqual(savedBefore);
	});

	test.each([
		['someone else has signed in', '2'],
		['they have signed out', NOBODY]
	])('is deleted when the app opens if %s', async (_, account) => {
		await leaveUnsavedChange();
		await updateOwner(account, await readOwner());

		await loadWorkouts();
		expect(localEntries.has(KEPT_KEY)).toBe(false);
		expect(storage().readWorkout()).toBeUndefined();
		await workoutsSaved();
		expect(await readSavedWorkout()).toBeUndefined();
	});

	test('does not replace a newer one that another tab makes meanwhile', async () => {
		await leaveUnsavedChange();
		const newer = structuredClone(storage().readWorkout()!);
		newer.exercises![0].sets.at(-1)!.entered = { fullReps: 12 };
		stopListening();

		await loadWorkouts();
		// The other tab's, before this one has saved what it put back.
		localEntries.set(KEPT_KEY, JSON.stringify({ changeId: 'newer', workout: newer }));
		await writePrivateData(await readOwner(), (store) => store.put(newer, 'workout-in-progress'));
		await workoutsSaved();

		expect(enteredReps(await readSavedWorkout())).toBe(12);
		expect(JSON.parse(localEntries.get(KEPT_KEY)!).changeId).toBe('newer');
	});

	test.each(['full', 'blocked'])('is still saved if localStorage is %s', async (problem) => {
		const workout = await startDay();
		const refuse = () => {
			throw new DOMException(problem, problem === 'full' ? 'QuotaExceededError' : 'SecurityError');
		};
		vi.spyOn(localStorage, 'setItem').mockImplementation(refuse);
		if (problem === 'blocked') vi.spyOn(localStorage, 'getItem').mockImplementation(refuse);

		workout.enter(workingAt(workout, 1).at(-1)!.id, { fullReps: 9 });
		await workoutsSaved();

		expect(enteredReps(await readSavedWorkout())).toBe(9);
		expect(localEntries.has(KEPT_KEY)).toBe(false);
	});
});

describe('ending', () => {
	test('only finishing ends it, and leaves out what was not done', async () => {
		let workout = await startDay();
		const allIds = workout.exercises.flatMap(({ sets }) => sets.map(({ id }) => id));
		for (const id of allIds) {
			workout.enter(id, { weight: 20 });
			markDone(workout, id);
		}
		await sending;
		expect(workout.isFinished).toBe(false);

		expect((await today()).dayInProgress).toBe('Push');
		const data = await pageData<WorkoutData>(loadWorkout);
		const todayData = {
			...toTodayData(await pageData<TodayPageData>(loadToday)),
			sessions: toTodaySessions(data.history)
		};
		expect(openWorkouts(storage(), todayData, new Date()).dayInProgress).toBe('Push');
		workout = await openWorkout();
		expect(workout.isFinished).toBe(false);

		undo(workout, allIds[0]);
		workout.finish();
		await sending;
		expect(workout.isFinished).toBe(true);
		expect(
			storedSets()
				.map(({ id }) => id)
				.sort()
		).toEqual(allIds.slice(1).sort());
		expect(await today()).toMatchObject({ dayInProgress: null, nextDay: { key: 'pull' } });
	});

	test('the Finish screen lists what was done, with the next targets', async () => {
		storeWorkout(1, '2026-12-29');
		let workout = await startDay();
		const [first, second] = workingAt(workout, 1);
		workout.enter(first.id, { weight: 60, fullReps: 9 });
		markDone(workout, first.id);
		workout.enter(second.id, { weight: 20 });
		markDone(workout, second.id);
		workout.finish();
		await sending;

		const { rows, subtitle, offer } = workout.summary!;
		expect(subtitle).toBe('2 minutes. You beat last time on 1 of 1 exercise.');
		expect(rows).toMatchObject([{ today: '60 × 9', comparison: 'Beat last time' }]);
		expect(offer).toBeNull();

		await today();
		workout = await startDay();
		const { target } = exerciseAt(workout, 1);
		expect(rows[0].next).toBe(`${target!.weight} × ${target!.reps}`);
	});

	test('there is no Finish screen with only warm-ups done', async () => {
		const workout = await startDay();
		const key = exerciseAt(workout, 1).key;
		workout.typeStartingWeight(key, '60');
		workout.giveStartingWeight(key);
		markDone(workout, warmupsAt(workout, 1)[0].id);
		workout.finish();
		await sending;

		expect(workout.summary).toBeNull();
	});

	test('a finished workout cannot be changed', async () => {
		const workout = await startDay();
		const [set] = workingAt(workout, 1);
		workout.finish();
		workout.enter(set.id, { weight: 60 });
		markDone(workout, set.id);
		workout.addExercise(MACHINE_PRESS);
		await sending;

		expect(storage().readWorkout()).toBeUndefined();
		expect(storedSets()).toEqual([]);
	});

	test('the screen for a workout in order does not end it', async () => {
		await startUnplanned();
		const data = await pageData<WorkoutData>(loadWorkout);
		new ActiveWorkout(storage(), storage().readWorkout()!, data, () => {});

		expect(storage().readWorkout()).toBeDefined();
	});
});

describe.each(['one-set', 'one-page'])('cancelling on the %s screen', (screen) => {
	type Workout = ActiveWorkout | OnePageWorkout;

	function openOnScreen(data: WorkoutData): Workout {
		stopListening();
		const Screen = screen === 'one-set' ? ActiveWorkout : OnePageWorkout;
		const workout = new Screen(storage(), storage().readWorkout()!, data, () => {
			sending = sendWaitingSets(storage(), connection);
		});
		stopListening = onWorkoutStorageChange(() => workout.refresh());
		return workout;
	}

	/** Starts Push, with a weight to begin at because of an earlier workout. */
	async function startPush(): Promise<Workout> {
		storeWorkout(1, '2026-12-28', [{}], 'legs');
		await download();
		const startOnScreen = screen === 'one-set' ? startWorkout : startOpenWorkout;
		startOnScreen(storage(), { setup: defaultSetup, revision: 2 }, 'push', new Date());
		await workoutsSaved();
		return openOnScreen(storage().readSavedData()!);
	}

	/** Does the next working set of the bench press, without waiting for it to be sent. */
	function doSet(workout: Workout) {
		vi.setSystemTime(Date.now() + MINUTE_MS);
		if (workout instanceof ActiveWorkout) {
			workout.changes.onDone();
			return;
		}
		const isLeft = (row: { type: SetType; isDone: boolean }) =>
			row.type === 'working' && !row.isDone;
		workout.toggleDone(workout.exercises[0].rows.find(isLeft)!.id);
	}

	function cancel(workout: Workout) {
		vi.setSystemTime(Date.now() + MINUTE_MS);
		if (workout instanceof ActiveWorkout) {
			workout.cancel();
			return;
		}
		workout.showPanel({ kind: 'cancel' });
		workout.cancelWorkout();
	}

	const doneIds = () => storage().readSets(storage().readWorkout()!.session.id).map(idOf);
	const idOf = ({ set }: { set: WorkoutSet }) => set.id;
	const pushSetsOnServer = () =>
		history()
			.filter(({ setupDay }) => setupDay === 'push')
			.flatMap(({ sets }) => sets);

	/** Nothing on the device shows the workout: not Today, History, last results or the next day. */
	function expectNoTrace() {
		expect(storage().readWorkout()).toBeUndefined();
		expect(storage().readOffers()).toEqual([]);
		const view = openToday(storage(), savedTodayData(storage())!, new Date());
		expect(view).toMatchObject({ dayInProgress: null, nextDay: { key: 'push' } });
		const { workouts } = listWorkouts(
			savedHistoryList(storage(), null)!,
			storage().readSessions(),
			storage()
		);
		expect(workouts.map(({ id }) => id)).toEqual([uuid(1)]);
	}

	test('removes sent sets from the server, and ends the workout without a Finish screen', async () => {
		const workout = await startPush();
		doSet(workout);
		await sending;
		doSet(workout);
		await sending;
		expect(pushSetsOnServer()).toHaveLength(2);

		cancel(workout);
		expect(workout).toMatchObject({ isFinished: true, isCancelled: true, summary: null });
		expectNoTrace();
		await sending;

		expect(pushSetsOnServer()).toEqual([]);
		await reopenApp();
		expectNoTrace();
		expect(await today()).toMatchObject({ dayInProgress: null, nextDay: { key: 'push' } });
	});

	test('works with no set done, and sends nothing', async () => {
		const workout = await startPush();
		cancel(workout);
		await sending;

		expect(workout).toMatchObject({ isFinished: true, summary: null });
		expectNoTrace();
		expect(sentPaths).toEqual([]);
	});

	test('with no connection, stays cancelled when the app is reopened, and is sent later', async () => {
		const workout = await startPush();
		doSet(workout);
		await sending;
		loseConnection();
		doSet(workout);
		await sending;
		const [sentId, unsentId] = doneIds();
		cancel(workout);
		await sending;

		await reopenApp();
		expectNoTrace();
		expect(pushSetsOnServer().map(({ id }) => id)).toEqual([sentId]);
		expect(storage().countWaitingSets()).toBe(1);

		reconnect();
		sentPaths = [];
		const bodies: string[] = [];
		await sendWaitingSets(storage(), (async (path: string, init: RequestInit = {}) => {
			bodies.push(String(init.body));
			return connection(path, init);
		}) as typeof fetch);
		expect(pushSetsOnServer()).toEqual([]);
		expect(sentPaths.at(-1)).toBe('/api/v1/sets/edits');
		expect(sentPaths).not.toContain('/api/v1/sets');
		expect(bodies.join()).not.toContain(unsentId);
		await reopenApp();
		expectNoTrace();
	});

	test('removes a set whose reply was lost', async () => {
		const workout = await startPush();
		beforeReply = (path) => {
			if (path === '/api/v1/sets') throw new TypeError('Failed to fetch');
		};
		doSet(workout);
		await sending;
		expect(pushSetsOnServer()).toHaveLength(1);
		expect(storage().countWaitingSets()).toBe(1);

		beforeReply = () => {};
		cancel(workout);
		await sending;
		expect(pushSetsOnServer()).toEqual([]);
		expectNoTrace();
	});

	test('removes a set that is being sent', async () => {
		const workout = await startPush();
		const isCancelled = new Promise<void>((done) => {
			beforeReply = (path) => {
				if (path !== '/api/v1/sets') return;
				beforeReply = () => {};
				cancel(workout);
				done();
			};
		});
		doSet(workout);
		await isCancelled;
		await sending;

		expect(sentPaths.at(-1)).toBe('/api/v1/sets/edits');
		expect(pushSetsOnServer()).toEqual([]);
		expectNoTrace();
	});

	test('changes nothing if the device cannot save all of it, and can be tried again', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const workout = await startPush();
		loseConnection();
		doSet(workout);
		doSet(workout);
		await sending;
		await workoutsSaved();
		const before = { ids: doneIds(), local: new Map(localEntries) };
		// Room for the first set's removal, and not for the second's.
		const save = localStorage.setItem.bind(localStorage);
		const full = vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
			if (key.endsWith(before.ids[1])) throw new DOMException('Full', 'QuotaExceededError');
			save(key, value);
		});

		cancel(workout);
		await sending;
		expect(workout.cancelProblem).toContain("couldn't cancel the workout");
		expect(workout).toMatchObject({ isFinished: false, isCancelled: false });
		if (workout instanceof OnePageWorkout) expect(workout.isPanelOpen).toBe(true);
		expect(localEntries).toEqual(before.local);
		await reopenApp();
		expect(doneIds()).toEqual(before.ids);

		full.mockRestore();
		cancel(workout);
		expect(workout).toMatchObject({ isFinished: true, cancelProblem: null });
		await sending;
		expectNoTrace();
	});
});

test('the one-page screen counts ticked warm-ups among the sets that cancelling deletes', async () => {
	storeWorkout(1, '2026-12-29');
	await startDay();
	const data = await pageData<WorkoutData>(loadWorkout);
	const page = new OnePageWorkout(storage(), storage().readWorkout()!, data, () => {});
	const [warmup] = page.exercises[0].rows;
	expect(warmup.type).toBe('warmup');
	expect(describeSetsToDelete(page.doneSetCount)).toBe(
		'No sets are done, so none will be deleted.'
	);

	page.toggleDone(warmup.id);
	expect(describeSetsToDelete(page.doneSetCount)).toContain('deletes 1 done set.');
	page.toggleDone(page.exercises[0].rows.at(-1)!.id);
	expect(describeSetsToDelete(page.doneSetCount)).toContain('deletes 2 done sets.');

	page.showPanel({ kind: 'cancel' });
	page.closePanel();
	expect(page).toMatchObject({ isFinished: false, doneSetCount: 2 });
});

describe.each(['one-set', 'one-page'])('completing sets on the %s screen', (screen) => {
	const isOneSet = screen === 'one-set';
	const { exercises } = defaultSetup.programme.days.push;
	const workingSetCount = exercises.reduce((sum, { sets }) => sum + sets, 0);

	async function openOnScreen(given?: WorkoutData) {
		await reopenApp();
		stopListening();
		const data = given ?? (await pageData<WorkoutData>(loadWorkout));
		const Screen = isOneSet ? ActiveWorkout : OnePageWorkout;
		const workout = new Screen(storage(), storage().readWorkout()!, data, () => {
			sending = sendWaitingSets(storage(), connection);
		});
		stopListening = onWorkoutStorageChange(() => workout.refresh());
		return workout;
	}

	function start() {
		const startOnScreen = isOneSet ? startWorkout : startOpenWorkout;
		startOnScreen(storage(), { setup: defaultSetup, revision: 2 }, 'push', new Date());
	}

	/** Puts a past workout of Push on the server, so that every exercise has a target. */
	function storePush(weightKg: number) {
		storeWorkout(
			1,
			'2026-12-29',
			exercises.map(({ exercise }, index) => ({
				exercise,
				equipment: annsEquipment(exerciseEquipment(exercise)).id,
				position: index + 1,
				weightKg
			}))
		);
	}

	const exerciseEquipment = (id: string) =>
		listUserExercises(db, ann.id).find((exercise) => exercise.id === id)!.equipment;

	function complete(workout: ActiveWorkout | OnePageWorkout) {
		vi.setSystemTime(Date.now() + MINUTE_MS);
		if (workout instanceof OnePageWorkout) workout.showPanel({ kind: 'finish' });
		workout.completeSets();
	}

	const savedSets = () =>
		storage()
			.readSessions()
			.flatMap(({ sets }) => sets.map(({ set }) => set));

	test('saves every set left, finishes and starts no rest', async () => {
		storePush(40);
		start();
		const workout = await openOnScreen();
		let rowCount = workingSetCount;
		if (workout instanceof OnePageWorkout) {
			rowCount = workout.untickedCount;
			expect(rowCount).toBeGreaterThan(workingSetCount);
		}
		expect(workout.whyCannotComplete).toBeNull();
		// A rest is kept with the workout, so one that started would be saved with it.
		const saveWorkout = vi.spyOn(WorkoutStorage.prototype, 'saveWorkout');

		complete(workout);
		await sending;

		expect(saveWorkout.mock.calls.filter(([saved]) => saved.rest)).toEqual([]);
		expect(workout.isFinished).toBe(true);
		expect(workout.summary).not.toBeNull();
		expect(storage().readWorkout()).toBeUndefined();
		const sets = storedSets().filter(({ sessionId }) => sessionId !== uuid(1));
		expect(sets).toHaveLength(rowCount);
		expect(sets.filter(({ isWarmup }) => !isWarmup)).toHaveLength(workingSetCount);
		expect(new Set(sets.map(({ completedAt }) => completedAt)).size).toBe(rowCount);
		expect(sentPaths.filter((path) => path === '/api/v1/sets')).toHaveLength(rowCount);
	});

	test('uses what is on screen, and does not change a set that is done', async () => {
		storePush(40);
		start();
		const workout = await openOnScreen();
		vi.setSystemTime(Date.now() + MINUTE_MS);
		if (workout instanceof ActiveWorkout) {
			workout.changes.onDone();
			workout.changes.onWeightChange(50);
			workout.changes.onRepsChange(3);
		} else {
			const working = workout.exercises[0].rows.filter(({ type }) => type === 'working');
			workout.toggleDone(working[0].id);
			workout.setWeight(working[1].id, 50);
			workout.setReps(working[1].id, 3);
		}
		const [done] = savedSets().filter(({ sessionId }) => sessionId !== uuid(1));

		complete(workout);
		await sending;

		const bench = storedSets().filter(
			(set) => set.sessionId !== uuid(1) && set.position === 1 && !set.isWarmup
		);
		expect(bench).toHaveLength(exercises[0].sets);
		expect(bench.find(({ id }) => id === done.id)).toMatchObject(done);
		expect(
			bench.filter(({ weightKg, fullReps }) => weightKg === 50 && fullReps === 3)
		).toHaveLength(1);
	});

	test('is refused while a set has no weight, and saves nothing', async () => {
		start();
		const workout = await openOnScreen();

		expect(workout.whyCannotComplete).toContain('Barbell Bench Press');
		complete(workout);

		expect(workout.isFinished).toBe(false);
		expect(savedSets()).toEqual([]);
	});

	test('counts 0 as a weight', async () => {
		storePush(0);
		start();
		const workout = await openOnScreen();

		complete(workout);

		expect(workout.isFinished).toBe(true);
	});

	test('with blank reps, saves nothing and says why', async () => {
		storePush(40);
		start();
		const workout = await openOnScreen();
		if (workout instanceof ActiveWorkout) {
			workout.changes.onRepsChange(null);
		} else {
			workout.setReps(workout.exercises[0].rows.at(-1)!.id, null);
		}

		complete(workout);

		expect(workout.completeProblem).toContain('Enter your reps');
		expect(workout.isFinished).toBe(false);
		expect(savedSets().filter(({ sessionId }) => sessionId !== uuid(1))).toEqual([]);
	});

	test('with no connection, sends each set once it returns', async () => {
		storePush(40);
		await download();
		loseConnection();
		start();
		const workout = await openOnScreen(storage().readSavedData());

		complete(workout);
		await sending;
		const ids = savedSets().map(({ id }) => id);
		expect(storage().countWaitingSets()).toBe(ids.length);

		reconnect();
		sentPaths = [];
		await sendWaitingSets(storage(), connection);
		expect(sentPaths.filter((path) => path === '/api/v1/sets')).toHaveLength(ids.length);
		expect(storedSets().filter(({ sessionId }) => sessionId !== uuid(1))).toHaveLength(ids.length);
	});
});

test('completing sends a set that was ticked and undone as an edit', async () => {
	storeWorkout(1, '2026-12-29');
	const workout = await startDay();
	for (const exercise of workout.exercises.slice(1)) workout.removeExercise(exercise.key);
	const [first] = workingAt(workout, 1);
	markDone(workout, first.id);
	await sending;
	undo(workout, first.id);
	await sending;
	sentPaths = [];

	expect(workout.completeSets()).toBeNull();
	await sending;

	expect(workout.rest).toBeNull();
	expect(sentPaths.filter((path) => path === '/api/v1/sets/edits')).toHaveLength(1);
	const sets = storedSets().filter(({ sessionId }) => sessionId !== uuid(1));
	expect(sets.filter(({ id }) => id === first.id)).toHaveLength(1);
});

describe('with no connection', () => {
	test('a day is started, done, reloaded and finished, then sent', async () => {
		storeWorkout(1, '2026-12-29');
		await download();
		loseConnection();
		startOpenWorkout(storage(), storage().readLastWorkingSetup()!, 'push', new Date());
		let workout = await openWorkout(storage().readSavedData());
		const first = workingAt(workout, 1)[2].id;
		expect(setWithId(workout, first).weight).toBe(60);
		markDone(workout, first);
		await sending;
		workout = await openWorkout(storage().readSavedData());
		const second = workingAt(workout, 1)[0].id;
		markDone(workout, second);
		workout.finish();
		await sending;
		await reopenApp();
		expect(storedSets()).toHaveLength(1);

		reconnect();
		await sendWaitingSets(storage(), connection);
		expect(
			history()
				.at(-1)!
				.sets.map(({ id }) => id)
		).toEqual([first, second]);
	});

	test('an unplanned workout is started and done, and History has it under its name', async () => {
		await download();
		loseConnection();
		startUnplannedWorkout(storage(), storage().readLastWorkingSetup()!, new Date());
		const workout = await openWorkout(storage().readSavedData());
		workout.addExercise(BENCH);
		const [set] = workingAt(workout, 1);
		workout.enter(set.id, { weight: 60 });
		markDone(workout, set.id);
		await sending;
		expect(openToday(storage(), savedTodayData(storage())!, new Date()).dayInProgress).toBe(
			'Unplanned workout'
		);
		workout.finish();
		await sending;
		await reopenApp();

		const listed = savedHistoryList(storage(), null)!;
		const { workouts } = listWorkouts(listed, storage().readSessions(), storage());
		expect(workouts).toMatchObject([{ dayName: 'Unplanned workout' }]);
		expect(savedHistoryWorkout(storage(), workouts[0].id)?.dayName).toBe('Unplanned workout');
	});

	test('the next day is the same as online after many unplanned workouts', async () => {
		storeWorkout(1, '2026-10-01', [{}], 'push');
		for (let index = 0; index < 40; index++) {
			const date = new Date(Date.UTC(2026, 9, 2 + index)).toISOString().slice(0, 10);
			storeWorkout(2 + index, date, [{ weightKg: 40 + (index % 2) }], UNPLANNED_WORKOUT_DAY);
		}
		await download();

		const offline = openToday(storage(), savedTodayData(storage())!, new Date());
		expect(offline.nextDay.key).toBe('pull');
		expect((await today()).nextDay.key).toBe('pull');
	});
});

describe('an unplanned workout', () => {
	test('is stored with its key and revision, and shows by its name', async () => {
		const workout = await startUnplanned();
		expect(workout).toMatchObject({ dayName: 'Unplanned workout', exercises: [] });
		expect((await today()).dayInProgress).toBe('Unplanned workout');
		workout.addExercise('barbell-squat');
		workout.addExercise(BENCH);
		expect(workout.exercises.map(({ position }) => position)).toEqual([1, 2]);
		const [set] = workingAt(workout, 2);
		workout.enter(set.id, { weight: 60 });
		markDone(workout, set.id);
		workout.finish();
		await sending;

		const [session] = history();
		expect(session).toMatchObject({
			setupDay: 'Unplanned workout',
			sets: [{ exercise: BENCH, position: 2, setupRevision: 2 }]
		});
		expect(dayNameReader(db, ann.id)(session)).toBe('Unplanned workout');
	});

	test('does not replace a workout in progress', async () => {
		await startDay();
		const before = storage().readWorkout();
		startUnplannedWorkout(storage(), { setup: defaultSetup, revision: 2 }, new Date());
		startOpenWorkout(storage(), { setup: defaultSetup, revision: 2 }, 'legs', new Date());

		expect(storage().readWorkout()).toEqual(before);
		expect(storage().readSessions()).toHaveLength(1);
	});

	test('leaves the next day as it was, but counts for rest', async () => {
		const programme = { ...defaultSetup.programme, minRestDays: 2 };
		useSetup({ ...defaultSetup, programme });
		storeWorkout(1, '2026-12-20', [{}], 'push');
		storeWorkout(2, '2026-12-30', [{}], UNPLANNED_WORKOUT_DAY);

		expect(await today()).toMatchObject({
			nextDay: { key: 'pull' },
			shortRest: { fullDaysRested: 0, minRestDays: 2 }
		});
	});

	test('a day of the setup with the same key is that day', async () => {
		const { days } = defaultSetup.programme;
		const programme = {
			rotation: ['push', UNPLANNED_WORKOUT_DAY, 'legs'],
			days: { ...days, [UNPLANNED_WORKOUT_DAY]: { ...days.pull, name: 'Mine' } }
		};
		useSetup({ ...defaultSetup, programme });
		storeWorkout(1, '2026-12-20', [{}], UNPLANNED_WORKOUT_DAY);

		expect((await today()).nextDay.key).toBe('legs');
	});
});

test('the same sets give the same next targets in any order', async () => {
	/** Does every set of Push in the order given, and returns what the next Push starts from. */
	async function nextTargets(order: (ids: string[]) => string[]) {
		db = createTestDb();
		ann = await addAccount(db, 'Ann');
		vi.stubGlobal('indexedDB', new IDBFactory());
		await loadWorkouts();
		const workout = await startDay();
		const repsById = new Map<string, number>();
		const inOrder = workout.exercises.flatMap(({ sets }) => sets);
		for (const [index, { id, type }] of inOrder.entries()) {
			const weight = type === 'warmup' ? 20 : 40;
			workout.enter(id, { weight, fullReps: 12 + (index % 3) });
			repsById.set(id, index);
		}
		for (const id of order(inOrder.map((set) => set.id))) markDone(workout, id);
		workout.finish();
		await sending;

		const [session] = history();
		const exercises = groupByExercise(session.sets, (id) => id);
		expect(exercises.map(({ position }) => position)).toEqual([1, 2, 3, 4, 5]);
		for (const { sets } of exercises) {
			const times = sets.map(({ completedAt }) => completedAt);
			expect(times).toEqual(times.toSorted());
		}
		const firstSets = exercises[0].sets.map(({ id }) => repsById.get(id));
		const next = await startDay();
		return { firstSets, targets: next.exercises.map(({ target }) => target) };
	}

	const inOrder = await nextTargets((ids) => ids);
	const reversed = await nextTargets((ids) => ids.toReversed());

	expect(reversed.firstSets).toEqual(inOrder.firstSets.toReversed());
	expect(reversed.targets).toEqual(inOrder.targets);
	expect(inOrder.targets).not.toContain(null);
});

describe('the rest after a set', () => {
	const [bench, press, incline] = defaultSetup.programme.days.push.exercises;
	const NO_TIMER = defaultSetup.screens.workout.filter(({ component }) => component !== 'timer');

	/** A setup whose one day has these exercises, with no warm-ups, and this rest timer if any. */
	function setupOf(exercises: Partial<ExerciseInDay>[], timer?: { seconds?: number }): Setup {
		const setup = structuredClone(defaultSetup);
		setup.screens.workout = timer ? [...NO_TIMER, { component: 'timer', ...timer }] : [...NO_TIMER];
		setup.programme.rotation = ['push'];
		const entries = exercises.map((change, index) => ({
			...[bench, press, incline][index],
			warmup: undefined,
			...change
		}));
		setup.programme.days = { push: { name: 'Push', exercises: entries } };
		return setup;
	}

	/** Starts the day with a starting weight for every exercise, so that any set can be ticked. */
	async function startWithWeights(setup: Setup) {
		const workout = await startDay('push', setup);
		for (const { key } of workout.exercises) {
			workout.typeStartingWeight(key, '40');
			workout.giveStartingWeight(key);
		}
		return workout;
	}

	/** The rest that follows each working set, by exercise. */
	const rests = (workout: OpenWorkout) =>
		workout.exercises.map(({ sets }) =>
			sets.filter(({ type }) => type !== 'warmup').map(({ restSeconds }) => restSeconds)
		);
	const setOf = (workout: OpenWorkout, exercise: number, set: number) =>
		workout.exercises[exercise].sets[set];

	test.each([
		{ rest: 'one number', restSeconds: 90, timer: { seconds: 200 }, expected: [90, 90, 90] },
		{
			rest: 'a list',
			restSeconds: [60, 70, 80],
			timer: { seconds: 200 },
			expected: [60, 70, 80]
		},
		{ rest: '0', restSeconds: 0, timer: { seconds: 200 }, expected: [null, null, null] },
		{ rest: "the setup's timer", timer: { seconds: 200 }, expected: [200, 200, 200] },
		{ rest: 'a timer with no length', timer: {}, expected: [120, 120, 120] },
		{ rest: 'no rest timer', expected: [null, null, null] }
	])('is $rest, and starts when the set is ticked', async ({ restSeconds, timer, expected }) => {
		const workout = await startWithWeights(setupOf([{ sets: 3, restSeconds }], timer));

		expect(rests(workout)).toEqual([expected]);
		for (const [index, seconds] of expected.entries()) {
			const { id } = setOf(workout, 0, index);
			markDone(workout, id);
			expect(workout.rest).toEqual(
				seconds && { startedAt: Date.now(), lengthSeconds: seconds, afterSetId: id }
			);
		}
	});

	test('of a set added past the end of a list is the last in the list', async () => {
		const workout = await startWithWeights(setupOf([{ sets: 2, restSeconds: [60, 90] }]));

		workout.addSet(workout.exercises[0].key);

		expect(rests(workout)).toEqual([[60, 90, 90]]);
	});

	test('never follows a warm-up, and ticking one ends the rest that is running', async () => {
		const workout = await startWithWeights(setupOf([{ warmup: 'barbell', restSeconds: 90 }]));
		const [warmup] = warmupsAt(workout, 1);
		expect(warmup.restSeconds).toBeNull();

		markDone(workout, workingAt(workout, 1)[0].id);
		markDone(workout, warmup.id);

		expect(workout.rest).toBeNull();
	});

	test('stops when its own tick is taken back or its set is removed, and no other', async () => {
		const workout = await startWithWeights(setupOf([{ sets: 3, restSeconds: 90 }]));
		const [first, second, third] = workingAt(workout, 1);
		markDone(workout, first.id);
		markDone(workout, second.id);

		undo(workout, first.id);
		expect(workout.rest).toMatchObject({ afterSetId: second.id });
		undo(workout, second.id);
		expect(workout.rest).toBeNull();

		markDone(workout, third.id);
		workout.removeSet(third.id);
		expect(workout.rest).toBeNull();
	});

	test("can be started by hand, with the timer's length or else 120 seconds", async () => {
		const withTimer = await startDay('push', setupOf([{}], { seconds: 200 }));
		withTimer.startRest();
		expect(withTimer.rest).toEqual({ startedAt: Date.now(), lengthSeconds: 200 });
		withTimer.finish();

		const without = await startDay('push', setupOf([{ restSeconds: 30 }]));
		without.startRest();
		expect(without.rest).toMatchObject({ lengthSeconds: 120 });
	});

	test('keeps a changed length and a skip over a reload, without changing any set', async () => {
		const workout = await startWithWeights(setupOf([{ sets: 2, restSeconds: 90 }]));
		markDone(workout, setOf(workout, 0, 0).id);

		workout.changeRestLength(15);
		workout.changeRestLength(15);
		workout.changeRestLength(-15);

		const reloaded = await openWorkout();
		expect(reloaded.rest).toMatchObject({ lengthSeconds: 105 });
		expect(rests(reloaded)).toEqual([[90, 90]]);
		reloaded.endRest();
		expect((await openWorkout()).rest).toBeNull();
	});

	test('is counted down from the clock on the one-page screen, and says when it is over', async () => {
		await startWithWeights(setupOf([{ restSeconds: 90 }]));
		const data = await pageData<WorkoutData>(loadWorkout);
		const open = () => new OnePageWorkout(storage(), storage().readWorkout()!, data, () => {});
		const page = open();
		const [row] = page.exercises[0].rows;
		expect(page.exercises[0].rest).toBe('1:30');
		page.toggleDone(row.id);
		expect(page.restTimeLeft).toBe('1:30');

		vi.setSystemTime(Date.now() + 30_000);
		page.readClock();
		expect(page.restTimeLeft).toBe('1:00');

		await reopenApp();
		vi.setSystemTime(Date.now() + MINUTE_MS);
		const later = open();
		expect(later.restTimeLeft).toBeNull();
		expect(later.isRestOver).toBe(true);
	});

	/** The one-page screen of the workout in progress. */
	async function openPage() {
		const data = await pageData<WorkoutData>(loadWorkout);
		return new OnePageWorkout(storage(), storage().readWorkout()!, data, () => {});
	}

	const rowsOf = (page: OnePageWorkout) => page.exercises.flatMap(({ rows }) => rows);
	const currentRows = (page: OnePageWorkout) =>
		rowsOf(page)
			.filter(({ isCurrent }) => isCurrent)
			.map(({ name }) => name);

	/** Ticks the current set until there's none, and says which each one was. */
	function tickInOrder(page: OnePageWorkout): string[] {
		const ticked: string[] = [];
		let current = rowsOf(page).find(({ isCurrent }) => isCurrent);
		while (current) {
			expect(currentRows(page)).toEqual([current.name]);
			ticked.push(current.name.replace(/.*, /, `${current.name.split(' ')[1]} `));
			page.toggleDone(current.id);
			current = rowsOf(page).find(({ isCurrent }) => isCurrent);
		}
		return ticked;
	}

	test('is the current one on the one-page screen in page order, and none when all are done', async () => {
		await startWithWeights(setupOf([{ sets: 2 }, { sets: 1 }]));
		const page = await openPage();

		expect(tickInOrder(page)).toEqual(['Bench set 1', 'Bench set 2', 'Shoulder set 1']);
		expect(currentRows(page)).toEqual([]);
		expect(page.exercises.map(({ hasCurrentSet }) => hasCurrentSet)).toEqual([false, false]);
	});

	test('goes back to an earlier set that is not ticked', async () => {
		await startWithWeights(setupOf([{ sets: 2 }, { sets: 1 }]));
		const page = await openPage();
		const [first, second] = page.exercises[0].rows;

		page.toggleDone(second.id);

		expect(currentRows(page)).toEqual([first.name]);
		page.toggleDone(first.id);
		expect(page.exercises.map(({ hasCurrentSet }) => hasCurrentSet)).toEqual([false, true]);
	});

	test('in a superset is every warm-up first, then round by round', async () => {
		await startWithWeights(
			setupOf([
				{ sets: 2, warmup: 'barbell', superset: 'a' },
				{ sets: 3, superset: 'a' },
				{ sets: 1 }
			])
		);
		const page = await openPage();
		const warmupCount = defaultSetup.warmups.barbell.length;

		const ticked = tickInOrder(page);

		expect(ticked.slice(0, warmupCount).every((name) => name.includes('warm-up'))).toBe(true);
		expect(ticked.slice(warmupCount)).toEqual([
			'Bench set 1',
			'Shoulder set 1',
			'Bench set 2',
			'Shoulder set 2',
			'Shoulder set 3',
			'Dumbbell set 1'
		]);
		expect(page.exercises.map(({ supersetLabel }) => supersetLabel)).toEqual([
			'Superset, 1 of 2',
			'Superset, 2 of 2',
			null
		]);
	});

	test.each([
		{
			sets: 'equal numbers',
			first: 2,
			second: 2,
			expected: [
				[null, null],
				[90, 90]
			]
		},
		{
			sets: 'more for the first exercise',
			first: 3,
			second: 1,
			expected: [[null, 30, 30], [90]]
		},
		{
			sets: 'more for the last exercise',
			first: 1,
			second: 3,
			expected: [[null], [90, 90, 90]]
		}
	])('in a superset with $sets is only after each round', async ({ first, second, expected }) => {
		const workout = await startWithWeights(
			setupOf([
				{ sets: first, restSeconds: 30, superset: 'a' },
				{ sets: second, restSeconds: 90, superset: 'a' }
			])
		);

		expect(rests(workout)).toEqual(expected);
	});

	const superset = () =>
		setupOf([
			{ sets: 2, restSeconds: 30, superset: 'a' },
			{ sets: 2, restSeconds: 60, superset: 'a' },
			{ sets: 2, restSeconds: 90, superset: 'a' }
		]);
	const places = (workout: OpenWorkout) =>
		workout.exercises.map(({ supersetPosition }) => supersetPosition);

	test('in a superset starts at the last exercise, even if an earlier set is not ticked', async () => {
		const workout = await startWithWeights(superset());

		markDone(workout, setOf(workout, 2, 0).id);

		expect(workout.rest).toMatchObject({ lengthSeconds: 90 });
		markDone(workout, setOf(workout, 0, 0).id);
		expect(workout.rest).toBeNull();
	});

	test('stays with a superset while two exercises are left in it', async () => {
		const workout = await startWithWeights(superset());

		workout.removeExercise(workout.exercises[1].key);
		expect(places(workout)).toEqual([1, 1]);
		expect(rests(workout)).toEqual([
			[null, null],
			[90, 90]
		]);

		workout.removeExercise(workout.exercises[1].key);
		expect(places(workout)).toEqual([null]);
		expect(rests(workout)).toEqual([[30, 30]]);
	});

	test('keeps a swapped exercise in its place in the superset, with some sets done', async () => {
		const workout = await startWithWeights(superset());
		markDone(workout, setOf(workout, 2, 0).id);

		workout.swapExercise(workout.exercises[2].key, MACHINE_PRESS);

		expect(places(workout)).toEqual([1, 1, 1, 1]);
		expect(rests(workout)).toEqual([[null, null], [null, null], [90], [90]]);
	});

	test('numbers the sets of a part-done swap together', async () => {
		const workout = await startWithWeights(setupOf([{ sets: 3, restSeconds: [60, 70, 80] }]));
		markDone(workout, setOf(workout, 0, 0).id);

		workout.swapExercise(workout.exercises[0].key, MACHINE_PRESS);

		expect(rests(workout)).toEqual([[60], [70, 80]]);
	});

	test('of an added exercise is its own, never part of a superset', async () => {
		const workout = await startWithWeights(superset());
		workout.removeExercise(workout.exercises[2].key);

		// The setup has this one in the superset, and it lands next to it.
		workout.addExercise(incline.exercise);

		expect(places(workout)).toEqual([1, 1, null]);
		expect(rests(workout)[2]).toEqual([90, 90]);
	});

	test('follows the order on screen once an exercise of a superset has moved', async () => {
		const workout = await startWithWeights(
			setupOf([
				{ sets: 1, restSeconds: 30, superset: 'a' },
				{ sets: 1, restSeconds: 60, superset: 'a' },
				{ sets: 1, restSeconds: 90 }
			])
		);
		const { key } = workout.exercises[0];

		workout.moveExercise(key, 1);
		expect(places(workout)).toEqual([2, 2, null]);
		expect(rests(workout)).toEqual([[null], [30], [90]]);

		workout.moveExercise(key, 1);
		expect(places(workout)).toEqual([null, null, null]);
		expect(rests(workout)).toEqual([[60], [90], [30]]);
	});

	test('gives each group its own key when part of a swapped exercise moves out of a superset', async () => {
		const workout = await startWithWeights(
			setupOf([{ superset: 'a' }, { superset: 'a' }, { sets: 1 }])
		);
		markDone(workout, setOf(workout, 0, 0).id);
		workout.swapExercise(workout.exercises[0].key, MACHINE_PRESS);
		const { key } = workout.exercises[1];
		workout.moveExercise(key, 1);
		workout.moveExercise(key, 1);
		const data = await pageData<WorkoutData>(loadWorkout);

		const page = new OnePageWorkout(storage(), storage().readWorkout()!, data, () => {});

		const keys = page.groups.map((group) => group.key);
		expect(keys).toHaveLength(3);
		expect(new Set(keys).size).toBe(3);
	});
});

describe('moving an exercise', () => {
	const order = (workout: OpenWorkout) => workout.exercises.map(({ position }) => position);

	test('keeps each place and target, through ticking, swapping and a reload', async () => {
		storeWorkout(1, '2026-12-29', Array(3).fill({ weightKg: 60, fullReps: 7 }));
		let workout = await startDay();
		const { key, target } = exerciseAt(workout, 1);

		workout.moveExercise(key, 1);
		markDone(workout, workingAt(workout, 1)[0].id);
		workout = await openWorkout();

		expect(order(workout)).toEqual([2, 1, 3, 4, 5]);
		expect(exerciseAt(workout, 1).target).toEqual(target);

		workout.swapExercise(exerciseAt(workout, 1).key, MACHINE_PRESS);
		workout.swapExercise(exerciseAt(workout, 2).key, 'barbell-curl');
		expect(order(workout)).toEqual([2, 1, 1, 3, 4, 5]);
		expect(workout.exercises[0].exerciseId).toBe('barbell-curl');
	});

	test('does nothing past either end', async () => {
		const workout = await startDay();

		workout.moveExercise(workout.exercises[0].key, -1);
		workout.moveExercise(workout.exercises.at(-1)!.key, 1);

		expect(order(workout)).toEqual([1, 2, 3, 4, 5]);
	});
});

describe('the offer to save a finished workout', () => {
	test('is kept, with the sets waiting to send, once the workout has ended', async () => {
		loseConnection();
		const workout = await startUnplanned();
		workout.addExercise(BENCH);
		workout.typeStartingWeight(workout.exercises[0].key, '60');
		workout.giveStartingWeight(workout.exercises[0].key);
		markDone(workout, workout.exercises[0].sets.at(-1)!.id);

		workout.finish();
		const id = workout.offerId;
		await reopenApp();

		expect(storage().readWorkout()).toBeUndefined();
		expect(storage().countWaitingSets()).toBe(1);
		expect(storage().readOffers()).toMatchObject([{ id, setupDay: UNPLANNED_WORKOUT_DAY }]);

		// Another workout leaves it there.
		await startDay();
		expect(storage().readOffers()).toHaveLength(1);

		storage().removeOffer(id!);
		await reopenApp();
		expect(storage().readOffers()).toEqual([]);
	});

	test.each([
		['the person signs out', async () => NOBODY],
		['someone else signs in', async () => String((await addAccount(db, 'Ben')).id)]
	])('is removed from the device when %s', async (_, nextAccount) => {
		const workout = await startUnplanned();
		workout.addExercise(BENCH);
		workout.typeStartingWeight(workout.exercises[0].key, '60');
		workout.giveStartingWeight(workout.exercises[0].key);
		markDone(workout, workout.exercises[0].sets.at(-1)!.id);
		workout.finish();
		await reopenApp();
		expect(storage().readOffers()).toHaveLength(1);

		// As the service worker does, once a reply says who's signed in.
		await updateOwner(await nextAccount(), await readOwner());
		await reopenApp();

		expect((await readPrivateData()).entries).toEqual(new Map());
		expect(storage().readOffers()).toEqual([]);
	});

	test('is not made for a workout done as planned', async () => {
		const workout = await startDay();
		markDone(workout, warmupsAt(workout, 1)[0].id);

		workout.finish();

		expect(workout.offerId).toBeUndefined();
		expect(storage().readOffers()).toEqual([]);
	});
});

describe("the one-page screen's top bar", () => {
	/** The Push day with a starting weight for every exercise, so that any set can be ticked. */
	async function openPage() {
		const workout = await startDay();
		for (const { key } of workout.exercises) {
			workout.typeStartingWeight(key, '40');
			workout.giveStartingWeight(key);
		}
		const data = await pageData<WorkoutData>(loadWorkout);
		return new OnePageWorkout(storage(), storage().readWorkout()!, data, () => {});
	}

	const rowsOf = (page: OnePageWorkout) => page.exercises.flatMap(({ rows }) => rows);
	const doneNames = (page: OnePageWorkout) =>
		rowsOf(page)
			.filter(({ isDone }) => isDone)
			.map(({ name }) => name);

	function tickLater(page: OnePageWorkout, setId: string) {
		vi.setSystemTime(Date.now() + MINUTE_MS);
		page.toggleDone(setId);
	}

	test.each([
		{ after: 0, shown: '0:00' },
		{ after: 526_000, shown: '8:46' },
		{ after: 3_599_999, shown: '59:59' },
		{ after: 3_723_000, shown: '1:02:03' },
		{ after: -5000, shown: '0:00' }
	])('shows $shown, $after ms after the workout started', async ({ after, shown }) => {
		const startedAt = Date.now();
		const page = await openPage();

		vi.setSystemTime(startedAt + after);
		page.readClock();

		expect(page.timeSoFar).toBe(shown);
	});

	test('counts the time from when the workout started, after a reload too', async () => {
		await openPage();
		vi.setSystemTime(Date.now() + 20 * MINUTE_MS);

		await reopenApp();
		const data = await pageData<WorkoutData>(loadWorkout);
		const later = new OnePageWorkout(storage(), storage().readWorkout()!, data, () => {});

		expect(later.timeSoFar).toBe('20:00');
	});

	test('says how many sets are left, warm-ups included', async () => {
		const page = await openPage();
		const rows = rowsOf(page);
		expect(rows.some(({ type }) => type === 'warmup')).toBe(true);
		expect(page.progress).toBe(`${rows.length} sets to go`);
		expect(page.isEverySetDone).toBe(false);

		for (const { id } of rows.slice(0, -1)) tickLater(page, id);
		expect(page.progress).toBe('1 set to go');
		expect(page.isEverySetDone).toBe(false);

		tickLater(page, rows.at(-1)!.id);
		expect(page.progress).toBe('All sets done');
		expect(page.isEverySetDone).toBe(true);
	});

	test('says that a workout with no sets has none, and doesn’t count it as done', async () => {
		await startUnplanned();
		const data = await pageData<WorkoutData>(loadWorkout);
		const page = new OnePageWorkout(storage(), storage().readWorkout()!, data, () => {});

		expect(page.progress).toBe('No sets yet');
		expect(page.isEverySetDone).toBe(false);
		expect(page.canUndoLastSet).toBe(false);
	});

	test('takes back ticks from the latest, whichever exercise, and keeps their values', async () => {
		const page = await openPage();
		const [first, second] = page.exercises;
		const warmup = first.rows[0];
		const other = second.rows.find(({ type }) => type !== 'warmup')!;
		const working = first.rows.find(({ type }) => type !== 'warmup')!;
		expect(page.canUndoLastSet).toBe(false);
		page.typeReps(other.id, '3');
		tickLater(page, warmup.id);
		tickLater(page, other.id);
		tickLater(page, working.id);

		page.undoLastSet();
		expect(doneNames(page)).toEqual([warmup.name, other.name]);

		page.undoLastSet();
		expect(doneNames(page)).toEqual([warmup.name]);
		expect(rowsOf(page).find(({ id }) => id === other.id)!.reps).toBe('3');

		page.undoLastSet();
		expect(page.canUndoLastSet).toBe(false);
		page.undoLastSet();
		expect(doneNames(page)).toEqual([]);
		expect(page.problem).toBeNull();
	});

	test('goes by when a set was last ticked, not where it is or when it was first done', async () => {
		const page = await openPage();
		const [early, late] = page.exercises[0].rows;
		tickLater(page, late.id);
		tickLater(page, early.id);
		tickLater(page, late.id);
		tickLater(page, late.id);

		page.undoLastSet();

		expect(doneNames(page)).toEqual([early.name]);
	});

	test('stops the rest that the tick it takes back had started, and no other', async () => {
		const page = await openPage();
		const [first, second] = page.exercises[0].rows.filter(({ type }) => type !== 'warmup');
		tickLater(page, first.id);
		tickLater(page, second.id);
		expect(page.restControl.state).toBe('resting');

		page.undoLastSet();
		expect(page.restControl).toEqual({ state: 'idle', time: '2:00' });

		page.pressRestControl();
		page.undoLastSet();
		expect(page.restControl.state).toBe('resting');
	});
});
