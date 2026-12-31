// Does whole workouts, from Today to the end, with the real pages' data, routes and database. Only
// the browser's storage and the connection are stand-ins.

import { readdirSync, readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { WorkoutSet } from '#lib/history/index.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import { addAccount } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { setupRevisions } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { listEquipment, removeEquipment } from '#lib/server/equipment/index.ts';
import { addSession, addSet, editSet, readHistory } from '#lib/server/history/index.ts';
import { setWeightUnit } from '#lib/server/weight/unit.ts';
import {
	defaultSetup,
	fiveByFiveExampleSetup,
	heavyDutyExampleSetup,
	type Setup
} from '#lib/setup/index.ts';
import { ActiveWorkout, type WorkoutData } from '#lib/workout/active-workout.svelte.ts';
import { sendWaitingSets } from '#lib/workout/send.ts';
import { onWorkoutStorageChange, WorkoutStorage } from '#lib/workout/storage.ts';
import {
	openToday,
	receiveTodayData,
	startWorkout,
	type TodayData,
	type TodayView
} from '#lib/workout/today.ts';
import { load as loadToday } from '../+page.server.ts';
import { POST as postSession } from '../api/v1/sessions/+server.ts';
import { POST as postSet } from '../api/v1/sets/+server.ts';
import Today from '#lib/workout/Today.svelte';
import { load as loadWorkout } from './+page.server.ts';
import { GET as getAccount } from './account/+server.ts';
import Workout from './Workout.svelte';

let db: Db;
let ann: User;
let ben: User;
/** Who the browser's cookie belongs to. */
let signedIn: User;
/** What the device holds. */
let device: Map<string, string>;
/** What the device held when each request was made. */
let deviceAtRequests: { path: string; text: string }[];
/** Answers in place of the server. Undefined lets the real route answer. */
let intercept: (path: string, body: string) => Response | undefined;
/** The latest send that a Done began. */
let sending: Promise<void>;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

const EVERY_DATE = { from: '0000-01-01', to: '9999-12-31' };
const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 31, 12) });
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	db = createTestDb();
	ann = signedIn = await addAccount(db, 'Ann');
	ben = await addAccount(db, 'Ben');
	device = new Map();
	deviceAtRequests = [];
	intercept = () => undefined;
	sending = Promise.resolve();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => device.get(key) ?? null,
		setItem: (key: string, value: string) => void device.set(key, value),
		removeItem: (key: string) => void device.delete(key),
		key: (index: number) => [...device.keys()][index] ?? null,
		get length() {
			return device.size;
		}
	});
	return () => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	};
});

const connection = (async (path: string, init: RequestInit = {}) => {
	deviceAtRequests.push({ path, text: [...device.values()].join('\n') });
	const intercepted = intercept(path, String(init.body));
	if (intercepted) return intercepted;

	const handlers: Record<string, (event: never) => unknown> = {
		'/workout/account': getAccount,
		'/api/v1/sessions': postSession,
		'/api/v1/sets': postSet
	};
	const request = new Request(`http://localhost${path}`, init);
	return (await handlers[path]({ locals: { user: signedIn }, request } as never)) as Response;
}) as typeof fetch;

/** Loads a page's data as the browser gets it. */
async function pageData<T>(load: (event: never) => unknown): Promise<T> {
	return structuredClone(await load({ locals: { user: signedIn } } as never)) as T;
}

const storageOf = (user: User) => new WorkoutStorage(user.id);

/** Loads Today, as opening the page does. */
async function today() {
	const data = await pageData<TodayData>(loadToday);
	receiveTodayData(storageOf(signedIn), data);
	return openToday(storageOf(signedIn), data, new Date());
}

const todayHtml = (view: TodayView) =>
	render(Today, { props: { view, problem: null, onstart: () => {} } }).body;

const start = (view: TodayView, day = view.nextDay.key) =>
	startWorkout(storageOf(signedIn), view.setupForNewWorkouts, day, new Date());

/** Opens the workout page, which is also what a reload does. */
async function openWorkout(): Promise<ActiveWorkout> {
	const storage = storageOf(signedIn);
	const data = await pageData<WorkoutData>(loadWorkout);
	return new ActiveWorkout(storage, storage.readWorkout()!, data, () => {
		sending = sendWaitingSets(storage, connection);
	});
}

const workoutHtml = (workout: ActiveWorkout) => render(Workout, { props: { workout } }).body;

/** Saves the set as it's entered, a minute after the last one, and waits for it to be sent. */
async function pressDone(workout: ActiveWorkout) {
	vi.setSystemTime(Date.now() + 60_000);
	workout.changes.onDone();
	await sending;
}

function giveStartingWeight(workout: ActiveWorkout, typed: string) {
	workout.typedStartingWeight = typed;
	workout.giveStartingWeight();
}

/** Does every set that's left, reloading the page before each one. */
async function finish(beforeEachSet: () => unknown = () => {}) {
	let workout = await openWorkout();
	while (!workout.isFinished) {
		if (workout.needsStartingWeight) giveStartingWeight(workout, '40');
		await beforeEachSet();
		await pressDone(workout);
		if (!workout.isFinished) workout = await openWorkout();
	}
}

/** Makes this Ann's current setup, without checking it. */
function useSetup(setup: unknown, revision: number) {
	db.insert(setupRevisions)
		.values({ userId: ann.id, revision, setup: setup as Setup })
		.run();
}

const storedSets = (user = ann) => readHistory(db, user.id, EVERY_DATE).flatMap(({ sets }) => sets);

const deviceSets = () =>
	storageOf(ann)
		.readSessions()
		.flatMap(({ sets }) => sets);

const programmedSetCount = (setup: Setup, day: string) =>
	setup.programme.days[day].exercises.reduce((sum, { sets }) => sum + sets, 0);

const uuidSession = (date: string, setupDay = 'push') => ({
	id: uuid(1),
	date,
	startedAt: `${date}T10:00:00.000Z`,
	setupDay
});

/** Puts a set in Ann's history on the server, in a session of its own date. */
function storeSet(number: number, change: Partial<WorkoutSet> = {}, date = '2026-12-29') {
	const session = uuidSession(date);
	addSession(db, ann.id, session);
	addSet(db, ann.id, {
		id: uuid(100 + number),
		sessionId: session.id,
		exercise: 'barbell-bench-press',
		equipment: 'gone',
		position: 1,
		weightKg: 60,
		fullReps: 8,
		partialReps: 0,
		restPauseReps: 0,
		isWarmup: false,
		reachedFailure: false,
		setupRevision: 1,
		completedAt: session.startedAt,
		...change
	});
}

const annsEquipment = (type: string) =>
	listEquipment(db, ann.id).find((piece) => piece.type === type)!;

describe.each([
	{ name: 'default', setup: defaultSetup },
	{ name: 'Heavy Duty', setup: heavyDutyExampleSetup },
	{ name: '5x5', setup: fiveByFiveExampleSetup }
])('with the $name setup', ({ setup }) => {
	const [firstDay, secondDay] = setup.programme.rotation;
	const { exercises } = setup.programme.days[firstDay];
	const setCount = programmedSetCount(setup, firstDay);

	test('a whole workout is saved, and Today moves on to the next day', async () => {
		useSetup(setup, 2);
		const before = await today();
		expect(before.nextDay.key).toBe(firstDay);
		expect(todayHtml(before)).toContain(`Start ${setup.programme.days[firstDay].name}`);

		start(before);
		expect(todayHtml(await today())).toContain('Continue workout');
		await finish(async () => {
			const html = workoutHtml(await openWorkout());
			expect(html).toContain('Done');
			expect(html).toContain('Reps');
		});

		const after = await today();
		expect(after).toMatchObject({ dayInProgress: null, unsentSetCount: 0 });
		expect(after.nextDay.key).toBe(secondDay);
		expect(storedSets().map(({ exercise, position }) => ({ exercise, position }))).toEqual(
			exercises.flatMap(({ exercise, sets }, index) =>
				Array(sets).fill({ exercise, position: index + 1 })
			)
		);
		expect(storedSets().every(({ setupRevision }) => setupRevision === 2)).toBe(true);
		// The server has it all, so the device doesn't need its copy.
		expect(deviceSets()).toEqual([]);
	});

	test('a setup that breaks before a workout is replaced by the last working one', async () => {
		useSetup(setup, 2);
		await today();
		useSetup({ ...setup, progression: {} }, 3);

		const view = await today();
		expect(view.isReceivedSetupBroken).toBe(true);
		expect(view.setupForNewWorkouts).toEqual({ revision: 2, setup });
		expect(todayHtml(view)).toContain('Your latest setup has a mistake in it');

		start(view);
		await finish();
		expect(storedSets()).toHaveLength(setCount);
		expect(storedSets().every(({ setupRevision }) => setupRevision === 2)).toBe(true);
	});

	test('a setup that breaks during a workout loses nothing', async () => {
		useSetup(setup, 2);
		start(await today());
		let revision = 2;

		await finish(async () => {
			useSetup({ schema: 'ironaut/1', name: 7 }, ++revision);
			expect((await today()).dayInProgress).toBe(setup.programme.days[firstDay].name);
		});

		expect(storedSets()).toHaveLength(setCount);
		expect(storedSets().every(({ setupRevision }) => setupRevision === 2)).toBe(true);
	});

	test('a server that fails for the whole workout stops nothing', async () => {
		useSetup(setup, 2);
		start(await today());
		intercept = () => new Response('Broken', { status: 500 });

		await finish();

		expect(storedSets()).toEqual([]);
		expect(deviceSets()).toHaveLength(setCount);
		expect(deviceSets().every(({ isConfirmed }) => !isConfirmed)).toBe(true);
		const view = await today();
		expect(view.nextDay.key).toBe(secondDay);
		expect(view.unsentSetCount).toBe(setCount);
		expect(todayHtml(view)).toContain('not sent yet');
	});
});

describe('Today', () => {
	test('says when there has been too little rest, and any day can still be started', async () => {
		const programme = { ...defaultSetup.programme, minRestDays: 2 };
		useSetup({ ...defaultSetup, programme }, 2);
		storeSet(1);

		const view = await today();
		expect(view.shortRest).toEqual({ fullDaysRested: 1, minRestDays: 2 });
		const html = todayHtml(view);
		expect(html).toContain('1 full day of rest');
		for (const name of ['Push', 'Pull', 'Legs']) expect(html).toContain(`Start ${name}`);

		start(view, 'legs');
		expect((await openWorkout()).dayName).toBe('Legs');
	});

	test('says nothing about rest once there has been enough', async () => {
		const programme = { ...defaultSetup.programme, minRestDays: 1 };
		useSetup({ ...defaultSetup, programme }, 2);
		storeSet(1);

		expect((await today()).shortRest).toBeNull();
	});

	test('ignores a workout whose sets were all removed', async () => {
		addSession(db, ann.id, uuidSession('2026-12-31'));

		expect((await today()).nextDay.key).toBe('push');
	});

	describe('when the server has a session but refused all its sets', () => {
		beforeEach(async () => {
			const programme = { ...defaultSetup.programme, minRestDays: 1 };
			useSetup({ ...defaultSetup, programme }, 2);
			intercept = (path) =>
				path === '/api/v1/sets' ? new Response(null, { status: 500 }) : undefined;
			start(await today());
			await finish();
		});

		test('the workout still counts', async () => {
			expect(readHistory(db, ann.id, EVERY_DATE)).toMatchObject([{ sets: [] }]);
			const view = await today();
			expect(view.nextDay.key).toBe('pull');
			expect(view.shortRest).toEqual({ fullDaysRested: 0, minRestDays: 1 });
		});

		test('it still counts when its sets are confirmed while Today is open', async () => {
			const data = await pageData<TodayData>(loadToday);
			receiveTodayData(storageOf(ann), data);
			intercept = () => undefined;
			await sendWaitingSets(storageOf(ann), connection);

			const view = openToday(storageOf(ann), data, new Date());
			expect(view.unsentSetCount).toBe(0);
			expect(view.nextDay.key).toBe('pull');
		});

		test('it stops counting once its sets are sent and then removed', async () => {
			intercept = () => undefined;
			await sendWaitingSets(storageOf(ann), connection);
			const editedAt = new Date().toISOString();
			for (const [index, set] of storedSets().entries()) {
				editSet(db, ann.id, { id: uuid(index + 1), editedAt, isRemoved: true, set });
			}

			expect((await today()).nextDay.key).toBe('push');
		});
	});

	test('two tabs with different revisions leave the newer one on the device', async () => {
		useSetup(defaultSetup, 1);
		const olderTab = await pageData<TodayData>(loadToday);
		useSetup(fiveByFiveExampleSetup, 2);
		const newerTab = await pageData<TodayData>(loadToday);
		receiveTodayData(storageOf(ann), newerTab);
		receiveTodayData(storageOf(ann), olderTab);
		expect(storageOf(ann).readLastWorkingSetup()?.revision).toBe(2);

		// Both tabs draw again when storage changes. Saving anything then would set off the other.
		const save = vi.spyOn(localStorage, 'setItem');
		for (const data of [olderTab, newerTab]) openToday(storageOf(ann), data, new Date());
		expect(save).not.toHaveBeenCalled();
	});

	test('carries on from a day that was picked', async () => {
		start(await today(), 'pull');
		await finish();

		expect((await today()).nextDay.key).toBe('legs');
	});

	test('does not start a second workout', async () => {
		const view = await today();
		start(view, 'push');
		start(view, 'legs');

		expect((await openWorkout()).dayName).toBe('Push');
	});

	test('uses the built-in setup when a broken one is all there has been', async () => {
		useSetup({}, 1);

		const { setupForNewWorkouts } = await today();
		expect(setupForNewWorkouts).toEqual({ revision: 1, setup: defaultSetup });
	});

	test('ends a workout that closed just after its last set', async () => {
		start(await today());
		const inProgress = storageOf(ann).readWorkout()!;
		await finish();
		storageOf(ann).saveWorkout(inProgress);

		expect((await today()).dayInProgress).toBeNull();
	});
});

describe('doing a workout', () => {
	test('asks for a starting weight, then uses it as the target', async () => {
		start(await today());
		const workout = await openWorkout();
		expect(workoutHtml(workout)).toContain('Starting weight (kg)');

		giveStartingWeight(workout, 'heavy');
		expect(workout.problem).toContain('Enter a weight');
		giveStartingWeight(workout, '80');

		expect(workout.values).toMatchObject({
			exercise: 'Barbell Bench Press',
			targetWeight: 80,
			aimReps: 6,
			weight: 80,
			nextWeightDown: 77.5,
			nextWeightUp: 82.5,
			reps: 6,
			warmupSets: [
				{ weight: 40, reps: 8 },
				{ weight: 55, reps: 4 },
				{ weight: 67.5, reps: 2 }
			],
			cueMessage: '80 kg for 6. Finish with a rep or two still in you.',
			nextExercise: 'Dumbbell Shoulder Press'
		});
		expect(workoutHtml(workout)).toContain('80 kg x 6');
	});

	test('sets the target from history, and says why it went up', async () => {
		const equipment = annsEquipment('barbell').id;
		for (const number of [1, 2, 3]) storeSet(number, { equipment, fullReps: 10 });
		start(await today(), 'push');
		const workout = await openWorkout();

		expect(workout.values.targetWeight).toBe(62.5);
		expect(workout.values.cueMessage).toContain('Move up to 62.5 kg. 62.5 kg for 6.');
		expect(workout.values.previousSessions).toEqual([
			{
				date: '2026-12-29',
				sets: Array(3).fill({ weight: 60, reps: 10, partials: 0, restPauseReps: 0 })
			}
		]);

		await pressDone(workout);
		expect(workout.values.targetWeight).toBe(62.5);
		expect(workout.values.cueMessage).not.toContain('Move up');
	});

	test('counts sets that are still waiting on the device in later targets', async () => {
		const programme = { ...heavyDutyExampleSetup.programme, rotation: ['push'] };
		useSetup({ ...heavyDutyExampleSetup, programme }, 2);
		intercept = () => new Response(null, { status: 503 });
		start(await today());
		await finish();
		vi.setSystemTime(new Date(2027, 0, 2, 12));
		start(await today());

		const workout = await openWorkout();
		expect(workout.needsStartingWeight).toBe(false);
		expect(workout.values).toMatchObject({ targetWeight: 40, aimReps: 7 });
	});

	test('uses the equipment last used for the exercise', async () => {
		const equipment = annsEquipment('machine').id;
		storeSet(1, { equipment });
		start(await today(), 'push');
		await pressDone(await openWorkout());

		expect(deviceSets()[0].set.equipment).toBe(equipment);
	});

	test('without equipment of the right type, a weight can still be typed and logged', async () => {
		removeEquipment(db, ann.id, annsEquipment('barbell').id);
		start(await today());
		const workout = await openWorkout();
		giveStartingWeight(workout, '61.3');

		expect(workout.values).toMatchObject({ nextWeightDown: null, nextWeightUp: null });
		await pressDone(workout);
		expect(storedSets()).toMatchObject([{ weightKg: 61.3 }]);
	});

	test('in lb, keeps the exact kg of a weight on the equipment', async () => {
		setWeightUnit(db, ann.id, 'lb');
		start(await today());
		const workout = await openWorkout();
		// 100 kg, to the two decimals that are shown.
		giveStartingWeight(workout, '220.46');
		workout.changes.onWeightChange(workout.values.nextWeightUp);
		await pressDone(workout);
		workout.changes.onWeightChange(224);
		await pressDone(workout);

		expect(storedSets().map(({ weightKg }) => weightKg)).toEqual([102.5, 224 * 0.45359237]);
	});

	test('asks for what is missing instead of saving a set without it', async () => {
		start(await today());
		const workout = await openWorkout();
		giveStartingWeight(workout, '60');

		workout.changes.onRepsChange(null);
		await pressDone(workout);
		expect(workoutHtml(workout)).toContain('Enter your reps');
		workout.changes.onRepsChange(6);
		workout.changes.onWeightChange(null);
		expect(workout.values.nextWeightUp).toBe(60);
		await pressDone(workout);
		expect(workout.problem).toContain('Enter a weight');
		expect(deviceSets()).toEqual([]);
	});

	test('a reload brings back everything entered', async () => {
		start(await today());
		let workout = await openWorkout();
		workout.typedStartingWeight = '6';
		workout = await openWorkout();
		expect(workout.typedStartingWeight).toBe('6');
		giveStartingWeight(workout, '60');
		workout = await openWorkout();
		expect(workout.values.targetWeight).toBe(60);

		await pressDone(workout);
		workout.changes.onWeightChange(62.5);
		workout.changes.onRepsChange(9);
		workout.changes.onPartialsChange(2);
		workout.changes.onRestPauseRepsChange(null);
		workout.changes.onTimerStart('rest', 123);

		const reloaded = await openWorkout();
		expect(reloaded.currentSet).toMatchObject({ position: 1, setNumber: 2 });
		expect(reloaded.values).toEqual(workout.values);
		expect(reloaded.values).toMatchObject({
			weight: 62.5,
			reps: 9,
			partials: 2,
			restPauseReps: null,
			timerStartPressedAt: { rest: 123 }
		});
	});

	test('keeps its setup and revision when a new one becomes active', async () => {
		start(await today());
		useSetup(fiveByFiveExampleSetup, 2);
		await today();
		await finish();

		expect(storedSets()).toHaveLength(programmedSetCount(defaultSetup, 'push'));
		expect(storedSets().every(({ setupRevision }) => setupRevision === 1)).toBe(true);
		expect((await today()).setupForNewWorkouts.revision).toBe(2);
	});

	test('follows what another tab saves', async () => {
		start(await today());
		const workout = await openWorkout();
		giveStartingWeight(workout, '60');
		await pressDone(await openWorkout());

		workout.refresh();
		expect(workout.currentSet?.setNumber).toBe(2);
		await finish();
		workout.refresh();
		expect(workout.isFinished).toBe(true);
	});
});

describe('saving and sending', () => {
	async function startedWorkout() {
		start(await today());
		const workout = await openWorkout();
		giveStartingWeight(workout, '60');
		return workout;
	}

	test('a set is on the device, with every field, before any request', async () => {
		useSetup(heavyDutyExampleSetup, 2);
		const workout = await startedWorkout();
		workout.changes.onPartialsChange(1);
		workout.changes.onRestPauseRepsChange(3);
		await pressDone(workout);

		const [{ set }] = deviceSets();
		expect(set).toEqual({
			id: expect.stringMatching(/^[0-9a-f-]{36}$/),
			sessionId: storageOf(ann).readWorkout()!.session.id,
			exercise: 'dumbbell-bench-press',
			equipment: annsEquipment('dumbbell').id,
			position: 1,
			weightKg: 60,
			fullReps: 6,
			partialReps: 1,
			restPauseReps: 3,
			isWarmup: false,
			reachedFailure: true,
			setupRevision: 2,
			completedAt: new Date().toISOString()
		});
		expect(deviceAtRequests[0].text).toContain(set.id);
		expect(storedSets()).toEqual([set]);
	});

	test('the session is sent first, and only once', async () => {
		const workout = await startedWorkout();
		await pressDone(workout);
		await pressDone(workout);

		const posts = deviceAtRequests
			.map(({ path }) => path)
			.filter((path) => path !== '/workout/account');
		expect(posts).toEqual(['/api/v1/sessions', '/api/v1/sets', '/api/v1/sets']);
	});

	test('the next Done also sends what is waiting', async () => {
		const workout = await startedWorkout();
		intercept = () => {
			throw new TypeError('Failed to fetch');
		};
		await pressDone(workout);
		expect(workoutHtml(workout)).toContain('1 set not sent yet');

		intercept = () => undefined;
		await pressDone(workout);
		expect(storedSets()).toHaveLength(2);
		expect(deviceSets().every(({ isConfirmed }) => isConfirmed)).toBe(true);
	});

	test('a set that is refused stays, and the others are sent', async () => {
		const workout = await startedWorkout();
		intercept = (path, body) =>
			path === '/api/v1/sets' && JSON.parse(body).fullReps === 6
				? Response.json({ message: 'No' }, { status: 400 })
				: undefined;
		await pressDone(workout);
		workout.changes.onRepsChange(7);
		await pressDone(workout);

		expect(storedSets()).toMatchObject([{ fullReps: 7 }]);
		expect(deviceSets().map(({ isConfirmed }) => isConfirmed)).toEqual([false, true]);
	});

	test('a session that the server has lost is sent again', async () => {
		const workout = await startedWorkout();
		// It says that it stored the session, and doesn't.
		intercept = (path) => (path === '/api/v1/sessions' ? new Response(null) : undefined);
		await pressDone(workout);
		expect(storedSets()).toEqual([]);

		intercept = () => undefined;
		await pressDone(workout);
		expect(storedSets()).toHaveLength(2);
	});

	test('a set saved while another is being sent is sent too', async () => {
		const workout = await startedWorkout();
		workout.changes.onDone();
		const firstSend = sending;
		vi.setSystemTime(Date.now() + 1000);
		workout.changes.onDone();
		await firstSend;

		expect(storedSets()).toHaveLength(2);
	});

	test('a set the device cannot save stays on the screen', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const workout = await startedWorkout();
		workout.changes.onRepsChange(9);
		vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
			throw new DOMException('Full', 'QuotaExceededError');
		});
		await pressDone(workout);

		expect(workout.problem).toContain("couldn't save the set");
		expect(workout.currentSet?.setNumber).toBe(1);
		expect(workout.values.reps).toBe(9);
	});

	test("one person's workout is never shown to or sent as another", async () => {
		const workout = await startedWorkout();
		// Ben signs in from another tab, so the browser's cookie is now Ben's.
		signedIn = ben;
		await pressDone(workout);
		expect(storedSets(ben)).toEqual([]);

		const bensToday = await today();
		expect(bensToday).toMatchObject({ dayInProgress: null, unsentSetCount: 0 });
		start(bensToday);
		await finish();
		expect(storedSets(ben)).toHaveLength(programmedSetCount(defaultSetup, 'push'));
		expect(storedSets(ann)).toEqual([]);

		signedIn = ann;
		expect(await today()).toMatchObject({ dayInProgress: 'Push', unsentSetCount: 1 });
		await finish();
		expect(storedSets(ann)).toHaveLength(programmedSetCount(defaultSetup, 'push'));
	});

	test('the page hears when a set has been sent', async () => {
		vi.stubGlobal('addEventListener', vi.fn());
		vi.stubGlobal('removeEventListener', vi.fn());
		const workout = await startedWorkout();
		const stop = onWorkoutStorageChange(() => workout.refresh());
		await pressDone(workout);
		stop();

		expect(workout.unsentSetCount).toBe(0);
	});
});

describe('the code', () => {
	const sourceFiles = ['src/lib/workout', 'src/routes'].flatMap((folder) =>
		readdirSync(folder, { recursive: true, encoding: 'utf8' })
			.filter((file) => /\.(ts|svelte)$/.test(file) && !file.endsWith('.test.ts'))
			.map((file) => ({
				file: `${folder}/${file}`,
				source: readFileSync(`${folder}/${file}`, 'utf8')
			}))
	);
	const filesContaining = (pattern: RegExp) =>
		sourceFiles.filter(({ source }) => pattern.test(source)).map(({ file }) => file);

	test('only storage.ts touches the storage for workouts', () => {
		expect(filesContaining(/localStorage\.|sessionStorage|indexedDB/)).toEqual([
			'src/lib/workout/storage.ts'
		]);
	});

	test('nothing knows which of the built-in setups is in use', () => {
		expect(filesContaining(/heavyDuty|fiveByFive|Heavy Duty|5x5/)).toEqual([]);
	});
});
