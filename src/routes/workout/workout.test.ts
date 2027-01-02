// Does whole workouts, from Today to the end, with the real pages' data, routes and database. Only
// the browser's storage and the connection are stand-ins.

import 'fake-indexeddb/auto';
import { readdirSync, readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { WorkoutSet } from '#lib/history/index.ts';
import { ACCOUNT_HEADER } from '#lib/offline/format.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import { addAccount } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { setupRevisions } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { addEquipment, listEquipment, removeEquipment } from '#lib/server/equipment/index.ts';
import { savePlates } from '#lib/server/equipment/plates.ts';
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
import {
	loadWorkouts,
	onWorkoutStorageChange,
	workoutsSaved,
	WorkoutStorage
} from '#lib/workout/storage.ts';
import {
	openToday,
	receiveTodayData,
	startWorkout,
	type TodayData,
	toTodaySessions,
	tryToStartWorkout
} from '#lib/workout/today.ts';
import {
	openTodayScreen,
	toPastList,
	toTodayData,
	type TodayPageData,
	type TodayScreen
} from '#lib/workout/today/screen.ts';
import { openWorkouts, previewWorkout, type WorkoutsView } from '#lib/workout/workouts.ts';
import Workouts from '#lib/workout/Workouts.svelte';
import WorkoutPreview from '#lib/workout/WorkoutPreview.svelte';
import { load as loadToday } from '../+page.server.ts';
import { POST as postSession } from '../api/v1/sessions/+server.ts';
import { POST as postSet } from '../api/v1/sets/+server.ts';
import { POST as postSetEdit } from '../api/v1/sets/edits/+server.ts';
import Today from '#lib/workout/Today.svelte';
import Targets from '#lib/workout/today/Targets.svelte';
import { load as loadWorkoutsPage } from '../workouts/+page.server.ts';
import { load as loadWorkout } from './+page.server.ts';
import { GET as getAccount } from './account/+server.ts';
import Workout from './Workout.svelte';

let db: Db;
let ann: User;
let ben: User;
/** Who the browser's cookie belongs to. */
let signedIn: User;
/** What the device's localStorage holds. */
let device: Map<string, string>;
/** What localStorage held when each request was made. */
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
	vi.stubGlobal('indexedDB', new IDBFactory());
	// Only asked who's signed in, when the device doesn't know whose it is.
	vi.stubGlobal('fetch', async () => {
		return new Response('ok', { headers: { [ACCOUNT_HEADER]: String(signedIn.id) } });
	});
	await loadWorkouts();
	return async () => {
		await workoutsSaved();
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
		'/api/v1/sets': postSet,
		'/api/v1/sets/edits': postSetEdit
	};
	const request = new Request(`http://localhost${path}`, init);
	const user = signedIn;
	const reply = (await handlers[path]({ locals: { user }, request } as never)) as Response;
	return fromIronaut(reply, user);
}) as typeof fetch;

/** Names the account in a reply, as the hook does for every one. A proxy's reply has no name. */
function fromIronaut(reply: Response, user = signedIn) {
	reply.headers.set(ACCOUNT_HEADER, String(user.id));
	return reply;
}

/** Loads a page's data as the browser gets it. */
async function pageData<T>(load: (event: never) => unknown): Promise<T> {
	return structuredClone(await load({ locals: { user: signedIn } } as never)) as T;
}

/** Closes the app, and opens it from what's on the device. */
async function reopenApp() {
	await workoutsSaved();
	await loadWorkouts();
}

const storageOf = (user: User) => new WorkoutStorage(user.id);

/** Loads Today, as opening the page does. */
async function today() {
	await reopenApp();
	const data = await pageData<TodayPageData>(loadToday);
	receiveTodayData(storageOf(signedIn), toTodayData(data));
	return openTodayScreen(storageOf(signedIn), data, toPastList(data), new Date());
}

const todayHtml = (view: TodayScreen) =>
	render(Today, { props: { view, problem: null, onstart: () => {}, onstartempty: () => {} } }).body;

const start = (view: TodayScreen, day = view.nextDay.key) =>
	startWorkout(storageOf(signedIn), view.setupForNewWorkouts, day, new Date());

/** Opens the workout page, which is also what a reload does. */
async function openWorkout(): Promise<ActiveWorkout> {
	await reopenApp();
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

function expectControls(html: string) {
	for (const name of ['Undo last set', 'Swap exercise', 'Finish workout']) {
		expect(html).toContain(`aria-label="${name}"`);
	}
	expect(html).toContain('Equipment:');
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
			expectControls(html);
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

	test('undo, swap and finish work from the first question to the last set', async () => {
		useSetup(setup, 2);
		start(await today());
		let workout = await openWorkout();
		expect(workout.needsStartingWeight).toBe(true);
		expectControls(workoutHtml(workout));

		workout.swapExercise('machine-chest-press');
		giveStartingWeight(workout, '40');
		await pressDone(workout);
		workout.undoLastSet();
		await sending;
		expect(workout.currentSet).toMatchObject({ position: 1, setNumber: 1 });
		await pressDone(workout);
		workout = await openWorkout();
		workout.finishEarly();
		await sending;

		expect(storedSets()).toMatchObject([{ exercise: 'machine-chest-press', weightKg: 40 }]);
		expect((await today()).dayInProgress).toBeNull();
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
		// The next workout can be started, and the others can be chosen.
		expect(html).toContain('Start Pull');
		for (const name of ['Push', 'Pull', 'Legs']) {
			expect(html).toMatch(new RegExp(`<button[^>]*aria-pressed[^>]*>\\s*${name}\\s*<`));
		}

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

	test.each([
		['one of its sets is', true, 'pull'],
		['its only set is', false, 'push']
	])('counts a workout by what is left when %s waiting to be removed', async (_, more, nextDay) => {
		storeSet(1);
		if (more) storeSet(2);
		await today();
		const [set] = storedSets();
		const session = uuidSession('2026-12-29');
		storageOf(ann).removeSet(session, set, new Date(), { leavesOtherSets: more });

		expect((await today()).nextDay.key).toBe(nextDay);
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
			const data = await pageData<TodayPageData>(loadToday);
			receiveTodayData(storageOf(ann), toTodayData(data));
			intercept = () => undefined;
			await sendWaitingSets(storageOf(ann), connection);

			const view = openToday(storageOf(ann), toTodayData(data), new Date());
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
		const olderTab = await pageData<TodayPageData>(loadToday);
		useSetup(fiveByFiveExampleSetup, 2);
		const newerTab = await pageData<TodayPageData>(loadToday);
		receiveTodayData(storageOf(ann), toTodayData(newerTab));
		receiveTodayData(storageOf(ann), toTodayData(olderTab));
		expect(storageOf(ann).readLastWorkingSetup()?.revision).toBe(2);

		// Both tabs draw again when storage changes. Saving anything then would set off the other.
		const save = vi.spyOn(localStorage, 'setItem');
		for (const data of [olderTab, newerTab])
			openToday(storageOf(ann), toTodayData(data), new Date());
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
				? fromIronaut(Response.json({ message: 'No' }, { status: 400 }))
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
		intercept = (path) =>
			path === '/api/v1/sessions' ? fromIronaut(new Response(null)) : undefined;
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

		// Ben signing in removed the rest of Ann's workout, but never a set that wasn't sent.
		signedIn = ann;
		const annsToday = await today();
		expect(annsToday).toMatchObject({ dayInProgress: null, unsentSetCount: 1 });
		expect(annsToday.nextDay.key).toBe('pull');
		start(annsToday);
		await finish();
		expect(storedSets(ann)).toHaveLength(1 + programmedSetCount(defaultSetup, 'pull'));
		expect(storedSets(ben)).toHaveLength(programmedSetCount(defaultSetup, 'push'));
	});

	test('an undo that was not sent outlives someone else signing in, and is sent later', async () => {
		const workout = await startedWorkout();
		await pressDone(workout);
		expect(storedSets(ann)).toHaveLength(1);
		intercept = () => new Response(null, { status: 503 });
		workout.undoLastSet();
		await sending;

		signedIn = ben;
		intercept = () => undefined;
		start(await today());
		await finish();

		signedIn = ann;
		start(await today());
		expect(
			storageOf(ann)
				.readSessions()
				.flatMap(({ undoneSets }) => undoneSets)
		).toHaveLength(1);
		await sendWaitingSets(storageOf(ann), connection);
		expect(storedSets(ann)).toEqual([]);
		await reopenApp();
		expect(
			storageOf(ann)
				.readSessions()
				.flatMap(({ undoneSets }) => undoneSets)
		).toMatchObject([{ isConfirmed: true }]);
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

describe('undo', () => {
	async function workoutWithOneSet() {
		start(await today());
		const workout = await openWorkout();
		giveStartingWeight(workout, '60');
		workout.changes.onWeightChange(62.5);
		workout.changes.onRepsChange(9);
		workout.changes.onPartialsChange(2);
		workout.changes.onRestPauseRepsChange(1);
		await pressDone(workout);
		return workout;
	}

	async function undo(workout: ActiveWorkout) {
		workout.undoLastSet();
		await sending;
	}

	const loggedValues = { weight: 62.5, reps: 9, partials: 2, restPauseReps: 1 };

	test('a sent set is removed from the server, and its values are filled in', async () => {
		const workout = await workoutWithOneSet();
		expect(storedSets()).toHaveLength(1);
		workout.changes.onRepsChange(4);
		await undo(workout);

		expect(storedSets()).toEqual([]);
		for (const page of [workout, await openWorkout()]) {
			expect(page.currentSet).toMatchObject({ position: 1, setNumber: 1 });
			expect(page.values).toMatchObject({ ...loggedValues, lastSetSavedAt: null });
			expect(page.loggedSetCount).toBe(0);
		}
	});

	test('a set that was never sent does not turn up later', async () => {
		intercept = () => new Response(null, { status: 503 });
		const workout = await workoutWithOneSet();
		await undo(workout);
		expect(workout.values).toMatchObject(loggedValues);
		expect(workout.unsentSetCount).toBe(0);

		intercept = () => undefined;
		await pressDone(workout);
		expect(storedSets().map(({ id }) => id)).toEqual(deviceSets().map(({ set }) => set.id));
		expect(storedSets()).toHaveLength(1);
	});

	test('a set undone while it is being sent stays undone', async () => {
		const workout = await workoutWithOneSet();
		vi.setSystemTime(Date.now() + 1000);
		workout.changes.onDone();
		const firstSend = sending;
		const undoneId = deviceSets()[1].set.id;
		workout.undoLastSet();
		await firstSend;

		const sentPaths = deviceAtRequests.map(({ path }) => path);
		expect(sentPaths.slice(-3)).toEqual(['/api/v1/sets', '/workout/account', '/api/v1/sets/edits']);
		for (const ids of [storedSets().map(({ id }) => id), deviceSets().map(({ set }) => set.id)]) {
			expect(ids).toHaveLength(1);
			expect(ids).not.toContain(undoneId);
		}
		expect((await openWorkout()).currentSet?.setNumber).toBe(2);
	});

	test('a set whose reply was lost is still removed', async () => {
		start(await today());
		const workout = await openWorkout();
		giveStartingWeight(workout, '60');
		// The server stores it, and the device never hears.
		intercept = (path, body) => {
			if (path !== '/api/v1/sets') return undefined;
			addSet(db, ann.id, JSON.parse(body));
			throw new TypeError('Failed to fetch');
		};
		await pressDone(workout);
		expect(storedSets()).toHaveLength(1);

		intercept = () => undefined;
		await undo(workout);
		expect(storedSets()).toEqual([]);
	});

	test('goes back to the last exercise', async () => {
		const workout = await workoutWithOneSet();
		await pressDone(workout);
		await pressDone(workout);
		expect(workout.currentSet?.position).toBe(2);

		await undo(workout);
		expect(workout.exerciseName).toBe('Barbell Bench Press');
		expect(workout.currentSet).toMatchObject({ position: 1, setNumber: 3 });
	});

	test('goes back to the exercise and equipment the set was done with', async () => {
		const workout = await workoutWithOneSet();
		const { equipmentId } = workout;
		workout.useEquipment(annsEquipment('machine').id);
		workout.swapExercise('machine-chest-press');
		await undo(workout);

		expect(workout).toMatchObject({ exerciseId: 'barbell-bench-press', equipmentId });
		expect(workout.values).toMatchObject(loggedValues);
	});

	test('does nothing when no set has been done', async () => {
		start(await today());
		const workout = await openWorkout();
		expect(workoutHtml(workout)).toMatch(/aria-label="Undo last set" aria-disabled="true"/);
		await undo(workout);

		expect(workout.currentSet?.setNumber).toBe(1);
		expect(deviceAtRequests).toEqual([]);
	});

	test('a workout whose only set was undone does not count, even before the server knows', async () => {
		const workout = await workoutWithOneSet();
		intercept = () => new Response(null, { status: 503 });
		await undo(workout);
		workout.finishEarly();
		await sending;

		expect(storedSets()).toHaveLength(1);
		expect((await today()).nextDay.key).toBe('push');
		start(await today());
		expect((await openWorkout()).needsStartingWeight).toBe(true);
	});

	test('a set the device cannot undo stays logged', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const workout = await workoutWithOneSet();
		vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
			throw new DOMException('Full', 'QuotaExceededError');
		});
		await undo(workout);

		expect(workout.problem).toContain("couldn't undo the set");
		expect(workout.loggedSetCount).toBe(1);
	});
});

describe('swapping', () => {
	const machinePress = 'machine-chest-press';

	test('gives the new exercise its own target from history', async () => {
		const equipment = annsEquipment('machine').id;
		storeSet(1, { exercise: machinePress, equipment, weightKg: 50, fullReps: 7 });
		start(await today(), 'push');
		const workout = await openWorkout();
		workout.swapExercise(machinePress);

		expect(workout.needsStartingWeight).toBe(false);
		expect(workout).toMatchObject({ exerciseName: 'Machine Chest Press', equipmentId: equipment });
		expect(workout.values).toMatchObject({ targetWeight: 50, weight: 50 });
	});

	test('part-way through, asks for a weight, covers the sets left and survives a reload', async () => {
		start(await today());
		let workout = await openWorkout();
		giveStartingWeight(workout, '60');
		await pressDone(workout);
		workout.changes.onRepsChange(3);
		workout.swapExercise(machinePress);

		workout = await openWorkout();
		expect(workout.needsStartingWeight).toBe(true);
		giveStartingWeight(workout, '30');
		expect(workout.values).toMatchObject({ weight: 30, reps: 6 });
		await pressDone(workout);
		await pressDone(workout);

		expect(workout.exerciseName).toBe('Dumbbell Shoulder Press');
		expect(storedSets().map(({ exercise, position }) => ({ exercise, position }))).toEqual([
			{ exercise: 'barbell-bench-press', position: 1 },
			{ exercise: machinePress, position: 1 },
			{ exercise: machinePress, position: 1 }
		]);
	});

	test('changes only this workout', async () => {
		start(await today(), 'push');
		const before = structuredClone(storageOf(ann).readWorkout()!.setup);
		const workout = await openWorkout();
		workout.swapExercise(machinePress);
		expect(storageOf(ann).readWorkout()!.setup).toEqual(before);
		workout.finishEarly();

		start(await today(), 'push');
		expect((await openWorkout()).exerciseId).toBe('barbell-bench-press');
	});

	test('a workout started before swapping existed can still be opened', async () => {
		start(await today());
		const stored = storageOf(ann).readWorkout()!;
		const older: Partial<typeof stored> = { ...stored };
		delete older.swappedInExerciseIds;
		delete older.pickedEquipmentIds;
		storageOf(ann).saveWorkout(older as typeof stored);

		const workout = await openWorkout();
		workout.swapExercise(machinePress);
		expect(workout.exerciseId).toBe(machinePress);
	});
});

describe('picking equipment', () => {
	test('the target follows it, and a reload keeps it', async () => {
		const [barbell, machine] = ['barbell', 'machine'].map((type) => annsEquipment(type).id);
		storeSet(1, { equipment: machine, weightKg: 45 });
		storeSet(2, { equipment: barbell, weightKg: 60 });
		start(await today(), 'push');
		const workout = await openWorkout();
		expect(workout.values.targetWeight).toBe(60);
		workout.changes.onWeightChange(70);
		workout.useEquipment(machine);

		for (const page of [workout, await openWorkout()]) {
			expect(page.values).toMatchObject({ targetWeight: 45, weight: 45 });
			expect(workoutHtml(page)).toContain(annsEquipment('machine').name);
		}
		await pressDone(workout);
		expect(storedSets().at(-1)).toMatchObject({ equipment: machine, weightKg: 45 });
	});

	test('asks for a starting weight on equipment with no history', async () => {
		start(await today());
		const workout = await openWorkout();
		giveStartingWeight(workout, '60');
		await pressDone(workout);
		workout.useEquipment(annsEquipment('machine').id);

		expect(workout.needsStartingWeight).toBe(true);
	});

	test("offers all of the person's equipment, with the exercise's type first", async () => {
		start(await today());
		const { equipmentChoices } = await openWorkout();

		expect(equipmentChoices[0].type).toBe('barbell');
		expect(equipmentChoices).toHaveLength(listEquipment(db, ann.id).length);
	});
});

describe('the load picture', () => {
	/** The words of the picture's band, which ends where the first part after it starts. */
	const captionOf = (workout: ActiveWorkout) =>
		workoutHtml(workout)
			.split('class="load-band')[1]
			?.split('class="part')[0]
			.match(/<p[^>]*>(.*?)<\/p>/s)?.[1]
			.trim();

	/** By name, because everyone also has starting equipment of each type. */
	const use = (workout: ActiveWorkout, name: string) =>
		workout.useEquipment(workout.equipmentChoices.find((choice) => choice.name === name)!.id);

	async function startWith(name: string) {
		start(await today());
		const workout = await openWorkout();
		use(workout, name);
		giveStartingWeight(workout, '60');
		return workout;
	}

	beforeEach(() => {
		addEquipment(db, ann.id, {
			name: 'Bar',
			type: 'barbell',
			weights: { listKg: [20, 60, 61, 70] },
			barKg: 15
		});
		addEquipment(db, ann.id, {
			name: 'Dumbbells',
			type: 'dumbbell',
			weights: { listKg: [24, 26] }
		});
		addEquipment(db, ann.id, { name: 'Belt', type: 'bodyweight', weights: { listKg: [0, 10] } });
	});

	test("uses the person's bar and plates, and follows the weight", async () => {
		savePlates(db, ann.id, [20, 2.5]);
		const workout = await startWith('Bar');

		expect(captionOf(workout)).toBe('20 + 2.5 each side');

		workout.changes.onWeightChange(70);
		expect(captionOf(workout)).toBe('20 + 2.5 + 2.5 + 2.5 each side');

		workout.changes.onWeightChange(61);
		expect(captionOf(workout)).toMatch(/Your plates can(&#39;|')t make 61 kg/);
		expect(workoutHtml(workout)).not.toContain('class="barbell');

		workout.changes.onWeightChange(null);
		expect(captionOf(workout)).toBeUndefined();
	});

	test('follows the equipment and the unit', async () => {
		setWeightUnit(db, ann.id, 'lb');
		const workout = await startWith('Dumbbells');

		expect(captionOf(workout)).toBe('60 lb in each hand');

		use(workout, 'Belt');
		giveStartingWeight(workout, '0');

		expect(captionOf(workout)).toBe('Bodyweight');
	});
});

describe('the Finish screen', () => {
	test.each([
		{ name: 'default', setup: defaultSetup },
		{ name: 'Heavy Duty', setup: heavyDutyExampleSetup },
		{ name: '5x5', setup: fiveByFiveExampleSetup }
	])(
		'with the $name setup, shows the targets that the next workout starts with',
		async ({ setup }) => {
			useSetup(setup, 2);
			start(await today());
			const workout = await openWorkout();
			while (!workout.isFinished) {
				if (workout.needsStartingWeight) giveStartingWeight(workout, '40');
				await pressDone(workout);
			}
			const { rows } = workout.summary!;
			const [day] = setup.programme.rotation;
			expect(rows).toHaveLength(setup.programme.days[day].exercises.length);

			start(await today(), day);
			let next = await openWorkout();
			for (const { name, next: target } of rows) {
				expect(next.exerciseName).toBe(name);
				const { targetWeight, aimReps } = next.values;
				expect(target).toBe(`${targetWeight} × ${aimReps}`);
				const position = next.currentSet!.position;
				while (next.currentSet?.position === position) await pressDone(next);
				if (!next.isFinished) next = await openWorkout();
			}
		}
	);

	test.each([
		{ name: 'also done at its own place', placesDone: 3 },
		{ name: 'not done at its own place', placesDone: 1 }
	])(
		'a swapped-in exercise $name gets the target its own place starts with next',
		async ({ placesDone }) => {
			const ownPosition = 3;
			const { exercises } = defaultSetup.programme.days.push;
			const swappedIn = exercises[ownPosition - 1];
			// The top of the replaced exercise's range, but not of its own, so the two targets differ.
			const reps = exercises[0].repRange[1];
			expect(reps).toBeLessThan(swappedIn.repRange[1]);

			start(await today());
			const workout = await openWorkout();
			workout.swapExercise(swappedIn.exercise);
			while (workout.currentSet!.position <= placesDone) {
				if (workout.needsStartingWeight) giveStartingWeight(workout, '20');
				workout.changes.onRepsChange(reps);
				await pressDone(workout);
			}
			workout.finishEarly();
			await sending;
			const row = workout.summary!.rows[0];
			expect(row.name).toBe('Incline Dumbbell Bench Press');

			start(await today(), 'push');
			const next = await openWorkout();
			while (next.currentSet!.position < ownPosition) {
				if (next.needsStartingWeight) giveStartingWeight(next, '40');
				await pressDone(next);
			}
			expect(next.exerciseName).toBe(row.name);
			expect(row.next).toBe(`${next.values.targetWeight} × ${next.values.aimReps}`);
		}
	);

	test('stays as it was once the device has forgotten the workout', async () => {
		start(await today());
		const workout = await openWorkout();
		giveStartingWeight(workout, '60');
		await pressDone(workout);
		workout.finishEarly();
		await sending;
		const shown = workout.summary;
		expect(shown!.rows).toHaveLength(1);

		// Today, opening in another tab, drops the device's copy.
		await today();
		expect(deviceSets()).toEqual([]);
		workout.refresh();

		expect(workout.isFinished).toBe(true);
		expect(workout.summary).toBe(shown);
	});
});

describe('finishing early', () => {
	test('keeps every set, sends those waiting, and moves on to the next day', async () => {
		start(await today());
		const workout = await openWorkout();
		giveStartingWeight(workout, '60');
		intercept = () => new Response(null, { status: 503 });
		await pressDone(workout);
		await pressDone(workout);
		expect(workout.setsLeft).toBe(programmedSetCount(defaultSetup, 'push') - 2);
		intercept = () => undefined;
		workout.finishEarly();
		await sending;

		expect(workout.isFinished).toBe(true);
		const html = workoutHtml(workout);
		expect(html).toContain('Push done');
		expect(html).toContain('Go to Today');
		expect(storedSets()).toHaveLength(2);
		expect(storageOf(ann).readWorkout()).toBeUndefined();
		expect(await today()).toMatchObject({ dayInProgress: null, nextDay: { key: 'pull' } });
	});

	test('with nothing logged, the day is still next, and there is no Finish screen', async () => {
		start(await today());
		(await openWorkout()).finishEarly();
		await sending;

		expect(await today()).toMatchObject({ dayInProgress: null, nextDay: { key: 'push' } });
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

/** Opens the Workouts page, as `today` does Today. */
async function workoutsPage() {
	await reopenApp();
	const data = await pageData<WorkoutData & Omit<TodayData, 'sessions'>>(loadWorkoutsPage);
	const storage = storageOf(signedIn);
	const todayData = { ...data, sessions: toTodaySessions(data.history) };
	receiveTodayData(storage, todayData);
	const view = openWorkouts(storage, todayData, new Date());
	const preview = (dayKey: string) =>
		previewWorkout(storage, data, view.setupForNewWorkouts.setup, dayKey);
	return { view, preview };
}

const workoutsHtml = (view: WorkoutsView) =>
	render(Workouts, {
		props: {
			view,
			unit: 'kg',
			preview: () => [],
			problem: null,
			onstart: () => {},
			onstartempty: () => {}
		}
	}).body;

/** An open preview of Legs. */
const previewHtml = (props: Partial<ComponentProps<typeof WorkoutPreview>> = {}) =>
	render(WorkoutPreview, {
		props: {
			open: true,
			title: 'Legs',
			lastDone: 'Not done yet',
			exercises: [],
			unit: 'kg',
			shortRest: null,
			isInProgress: false,
			problem: null,
			onstart: () => {},
			onclose: () => {},
			...props
		}
	}).body;

const cardOf = (view: WorkoutsView, key: string) =>
	view.workouts.find((workout) => workout.key === key)!;

/** A past workout of one day, with one set. */
function storeWorkout(number: number, setupDay: string, date: string) {
	const session = { ...uuidSession(date, setupDay), id: uuid(number) };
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
		completedAt: session.startedAt
	});
}

describe('Workouts', () => {
	test('has each day once, with those in the rotation first and in its order', async () => {
		const { days } = defaultSetup.programme;
		const programme = {
			...defaultSetup.programme,
			days: { extra: { ...days.push, name: 'Extra' }, ...days },
			rotation: ['legs', 'push', 'legs', 'pull']
		};
		useSetup({ ...defaultSetup, programme }, 2);

		const { view } = await workoutsPage();

		expect(view.workouts.map(({ key }) => key)).toEqual(['legs', 'push', 'pull', 'extra']);
	});

	test.each([
		['2026-12-31', 'Today'],
		['2026-12-30', 'Yesterday'],
		['2026-12-27', '4 days ago']
	])('says that a workout done on %s was last done: %s', async (date, words) => {
		storeWorkout(1, 'push', '2026-12-01');
		storeWorkout(2, 'push', date);

		const { view } = await workoutsPage();

		expect(cardOf(view, 'push').lastDone).toBe(words);
		expect(workoutsHtml(view)).toContain(`Last done: ${words}`);
	});

	test('counts calendar days, not hours', async () => {
		vi.setSystemTime(new Date(2026, 11, 31, 0, 5));
		storeWorkout(1, 'push', '2026-12-30');

		expect(cardOf((await workoutsPage()).view, 'push').lastDone).toBe('Yesterday');
	});

	test('says when a workout has not been done yet', async () => {
		const { view } = await workoutsPage();

		expect(view.workouts.map(({ lastDone }) => lastDone)).toEqual([null, null, null]);
		expect(workoutsHtml(view)).toContain('Not done yet');
	});

	test('shortens the exercise names, and marks the next workout in words', async () => {
		storeWorkout(1, 'push', '2026-12-30');

		const { view } = await workoutsPage();
		const html = workoutsHtml(view);

		expect(html).toContain(
			'Barbell Bench Press, Dumbbell Shoulder Press, Incline Dumbbell Bench Press and 2 more'
		);
		expect(html.split('Next workout')).toHaveLength(2);
		expect(view.workouts.filter(({ isNext }) => isNext).map(({ key }) => key)).toEqual([
			(await today()).nextDay.key
		]);
	});

	test('has a button back to Setup, and no other link there', async () => {
		const { view } = await workoutsPage();

		const html = workoutsHtml(view);
		expect(html).toContain('aria-label="Back to Setup"');
		expect(html.split('href="/setups"')).toHaveLength(2);
	});

	test('counts a workout that is only on the device', async () => {
		intercept = () => new Response(null, { status: 503 });
		start(await today(), 'pull');
		await finish();

		expect(cardOf((await workoutsPage()).view, 'pull').lastDone).toBe('Today');
	});

	test('does not count a workout with no sets left, or the one in progress', async () => {
		addSession(db, ann.id, uuidSession('2026-12-30', 'legs'));
		start(await today(), 'push');
		const workout = await openWorkout();
		giveStartingWeight(workout, '60');
		await pressDone(workout);

		const { view } = await workoutsPage();

		expect(view.dayInProgress).toBe('Push');
		expect(view.workouts.map(({ lastDone }) => lastDone)).toEqual([null, null, null]);
		expect(workoutsHtml(view)).toContain('Continue workout');
	});

	test('warns about a broken setup', async () => {
		useSetup({}, 2);

		expect(workoutsHtml((await workoutsPage()).view)).toContain(
			'Your latest setup has a mistake in it'
		);
	});

	test('the preview gives the rest advice that Today does, and can still start', async () => {
		const programme = { ...defaultSetup.programme, minRestDays: 2 };
		useSetup({ ...defaultSetup, programme }, 2);
		storeSet(1);
		const { view, preview } = await workoutsPage();

		const html = previewHtml({ exercises: preview('legs'), shortRest: view.shortRest });

		const advice = todayHtml(await today()).match(/You've had [^<]+/)![0];
		expect(html).toContain(advice);
		expect(html).toContain('Start Legs');
		expect(html).toContain('3 sets of');
		expect(html).toContain('Needs a starting weight');
	});

	test('the preview says why the device cannot save the workout, and can be tried again', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { view } = await workoutsPage();
		vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
			throw new DOMException('Full', 'QuotaExceededError');
		});
		const { setupForNewWorkouts } = view;
		const problem = tryToStartWorkout(storageOf(ann), setupForNewWorkouts, 'legs', new Date());

		const html = previewHtml({ problem });

		expect(html).toContain("This device can't save a workout.");
		expect(html).toContain('Start Legs');
	});

	test('the preview offers to continue a workout in progress, not to start another', () => {
		const html = previewHtml({ isInProgress: true });

		expect(html).toContain('href="/workout"');
		expect(html).toContain('Continue workout');
		expect(html).not.toContain('Start Legs');
	});

	test.each([
		{ name: 'default', setup: defaultSetup, unit: 'kg' as const },
		{ name: 'Heavy Duty', setup: heavyDutyExampleSetup, unit: 'lb' as const },
		{ name: '5x5', setup: fiveByFiveExampleSetup, unit: 'kg' as const }
	])('previews the targets of the workout screen with the $name setup', async ({ setup, unit }) => {
		useSetup(setup, 2);
		setWeightUnit(db, ann.id, unit);
		const [day] = setup.programme.rotation;
		// Leaves history for the first exercises only, with enough reps to move a weight up.
		start(await today(), day);
		let workout = await openWorkout();
		while (workout.currentSet!.position <= 2) {
			if (workout.needsStartingWeight) giveStartingWeight(workout, '40');
			workout.changes.onRepsChange(20);
			await pressDone(workout);
		}
		workout.finishEarly();
		vi.setSystemTime(new Date(2027, 0, 5, 12));

		const previewed = (await workoutsPage()).preview(day).map(({ target }) => target);
		start(await today(), day);
		workout = await openWorkout();
		const shown = [];
		while (!workout.isFinished) {
			const { targetWeight: weight, aimReps: reps } = workout.values;
			if (workout.currentSet!.setNumber === 1) {
				shown.push(workout.needsStartingWeight ? null : { weight, reps });
			}
			if (workout.needsStartingWeight) giveStartingWeight(workout, '40');
			await pressDone(workout);
		}

		expect(previewed).toEqual(shown);
		expect(previewed[0]).not.toBeNull();
		expect(previewed.at(-1)).toBeNull();
	});
});

describe('what Today shows', () => {
	/** Today is Thursday 31 December 2026, so last week is 21 to 27 December. */
	const storePastWorkouts = () => {
		storeWorkout(1, 'legs', '2026-12-20');
		storeWorkout(2, 'push', '2026-12-22');
		storeWorkout(3, 'pull', '2026-12-27');
		storeWorkout(4, 'legs', '2026-12-28');
	};

	/** One past Push workout, with these sets of the bench press on the barbell. */
	function storeBench(...sets: [weightKg: number, fullReps: number, isWarmup?: boolean][]) {
		const session = { ...uuidSession('2026-12-24', 'push'), id: uuid(1) };
		addSession(db, ann.id, session);
		const barbell = listEquipment(db, ann.id).find(({ type }) => type === 'barbell')!;
		sets.forEach(([weightKg, fullReps, isWarmup = false], index) => {
			addSet(db, ann.id, {
				id: uuid(100 + index),
				sessionId: session.id,
				exercise: 'barbell-bench-press',
				equipment: barbell.id,
				position: 1,
				weightKg,
				fullReps,
				partialReps: 0,
				restPauseReps: 0,
				isWarmup,
				reachedFailure: false,
				setupRevision: 1,
				completedAt: `2026-12-24T12:0${index}:00.000Z`
			});
		});
	}

	const benchOf = (view: TodayScreen) => view.preview('push')[0];

	test("the last result is the heaviest weight, with every working set's reps at it", async () => {
		storeBench([20, 10, true], [60, 8], [60, 7], [55, 12]);

		const view = await today();

		expect(benchOf(view).lastResult).toEqual({ weight: 60, reps: [8, 7] });
		expect(benchOf(view)).toEqual((await workoutsPage()).preview('push')[0]);
	});

	test('targets and last results are in the unit the person uses, which is named', async () => {
		storeBench([60, 8]);
		setWeightUnit(db, ann.id, 'lb');
		storeWorkout(2, 'legs', '2026-12-28');

		const view = await today();

		expect(view.nextDay.key).toBe('push');
		expect(benchOf(view).lastResult).toEqual({ weight: 132.28, reps: [8] });
		const html = todayHtml(view);
		expect(html).toContain('weights in lb');
		expect(html).toContain('132.28 × 8');
	});

	test('each workout says when it was last done', async () => {
		storeWorkout(1, 'legs', '2026-12-24');

		const view = await today();

		expect(view.nextDay.key).toBe('push');
		expect(todayHtml(view)).toContain('Not done yet');
		expect(view.workouts.find(({ key }) => key === 'legs')!.lastDone).toBe('7 days ago');
	});

	test('last week runs from Monday to Sunday, before this week', async () => {
		storePastWorkouts();

		const { lastWeek } = await today();

		expect(lastWeek.map(({ date, shownName }) => [date, shownName])).toEqual([
			['2026-12-21', null],
			['2026-12-22', 'Push'],
			['2026-12-23', null],
			['2026-12-24', null],
			['2026-12-25', null],
			['2026-12-26', null],
			['2026-12-27', 'Pull']
		]);
	});

	test('recent workouts are the latest three, each linking to it in History', async () => {
		storePastWorkouts();

		const view = await today();

		expect(view.recent).toEqual([
			{ id: uuid(4), dayName: 'Legs', date: '28 December' },
			{ id: uuid(3), dayName: 'Pull', date: '27 December' },
			{ id: uuid(2), dayName: 'Push', date: '22 December' }
		]);
		expect(todayHtml(view)).toContain(`href="/history/${uuid(4)}"`);
	});

	test('a workout that is only on this device is a recent one, but not while in progress', async () => {
		intercept = () => new Response('', { status: 503 });
		start(await today());
		const workout = await openWorkout();
		giveStartingWeight(workout, '40');
		await pressDone(workout);

		expect((await today()).recent).toEqual([]);

		await finish();
		expect(storedSets()).toEqual([]);
		expect((await today()).recent).toMatchObject([{ dayName: 'Push', date: '31 December' }]);
	});

	test('while a workout is in progress, nothing offers to start another', async () => {
		start(await today());

		const html = todayHtml(await today());

		expect(html).toContain('In progress');
		expect(html).toContain('Continue workout');
		expect(html).not.toMatch(new RegExp('Start (Push|Pull|Legs|an empty)|Choose a workout'));
	});

	test.each([
		[true, 1],
		[false, 0]
	])('links to Setup while a change is waiting: %s', async (isChangeWaiting, links) => {
		const view = await today();

		const { body } = render(Today, {
			props: { view, problem: null, isChangeWaiting, onstart: () => {}, onstartempty: () => {} }
		});

		expect(body.split('href="/setups"')).toHaveLength(links + 1);
	});

	test('an exercise with no added weight shows reps only', () => {
		const exercise = {
			sets: 3,
			repRange: [6, 10],
			mainMuscles: [],
			superset: null,
			load: null
		} as const;
		const { body } = render(Targets, {
			props: {
				unit: 'kg',
				exercises: [
					{
						...exercise,
						name: 'Hanging Leg Raise',
						target: { weight: 0, reps: 8 },
						lastResult: { weight: 0, reps: [7, 6] }
					},
					{ ...exercise, name: 'Pull-Up', target: null, lastResult: null }
				]
			}
		});
		const tag = new RegExp('<[^>]*>', 'g');
		const words = body.replace(tag, ' ').replace(new RegExp('\\s+', 'g'), ' ');

		expect(words).toContain('target 8 reps last 7, 6 reps');
		expect(words).toContain('Pull-Up Needs a starting weight');
		expect(words).not.toContain('×');
	});
});
