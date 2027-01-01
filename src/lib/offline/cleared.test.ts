// What a device drops, keeps and sends once its owner has deleted their workouts somewhere else, with the
// real routes and database. `tests/e2e/clear-workouts.test.ts` does the same with two phones.

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { WorkoutSession, WorkoutSet } from '#lib/history/index.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import { addAccount, signedInDevice } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { uuidFrom } from '#lib/server/history/id-from-text.ts';
import { addWorkout, readHistory } from '#lib/server/history/index.ts';
import { clearTrainingData, type WhatToClear } from '#lib/server/training-data/clear.ts';
import { ActiveWorkout } from '#lib/workout/active-workout.svelte.ts';
import { OnePageWorkout } from '#lib/workout/one-page.svelte.ts';
import { OpenWorkout } from '#lib/workout/open-workout.svelte.ts';
import {
	loadWorkouts,
	onWorkoutStorageChange,
	workoutsSaved,
	WorkoutStorage
} from '#lib/workout/storage.ts';
import {
	openToday,
	savedTodayData,
	startUnplannedWorkout,
	startWorkout,
	tryToStartWorkout
} from '#lib/workout/today.ts';
import { GET as getDownload } from '../../routes/api/v1/offline/+server.ts';
import { POST as postSession } from '../../routes/api/v1/sessions/+server.ts';
import { POST as postSet } from '../../routes/api/v1/sets/+server.ts';
import { POST as postEdit } from '../../routes/api/v1/sets/edits/+server.ts';
import { GET as getAccount } from '../../routes/workout/account/+server.ts';
import { ACCOUNT_HEADER } from './format.ts';
import { readUnsentSets } from './queue.ts';
import { refreshSavedData } from './refresh.ts';
import { sendWaiting } from './send.ts';
import { readOwner, readPrivateData, updateOwner, writePrivateData } from './store.ts';

let db: Db;
let ann: User;
let ben: User;
let storage: WorkoutStorage;
let local: Map<string, string>;
/** The path of each request. */
let requests: string[];

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

const MINUTE = 60_000;
const CLEARED_AT = new Date('2027-01-05T12:00:00.000Z');
/** A time this many minutes after the clear, or before it if negative. */
const at = (minutes: number) => new Date(CLEARED_AT.getTime() + minutes * MINUTE);

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: at(-60) });
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	db = createTestDb();
	ann = await addAccount(db, 'Ann');
	ben = await addAccount(db, 'Ben');
	requests = [];
	local = new Map();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => local.get(key) ?? null,
		setItem: (key: string, value: string) => void local.set(key, value),
		removeItem: (key: string) => void local.delete(key),
		key: (index: number) => [...local.keys()][index] ?? null,
		get length() {
			return local.size;
		}
	});
	vi.stubGlobal('indexedDB', new IDBFactory());
	vi.stubGlobal('fetch', server);
	await useDeviceAs(ann);
	storage = new WorkoutStorage(ann.id);
	return async () => {
		await workoutsSaved();
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	};
});

const routes: Record<string, (event: never) => unknown> = {
	'/workout/account': getAccount,
	'/api/v1/offline': getDownload,
	'/api/v1/sessions': postSession,
	'/api/v1/sets': postSet,
	'/api/v1/sets/edits': postEdit,
	'/health': () => new Response('ok')
};

const server = (async (path: string, init: RequestInit = {}) => {
	requests.push(path);
	const request = new Request(`http://localhost${path}`, init);
	const reply = (await routes[path]({ locals: { user: ann }, request } as never)) as Response;
	// The hook names the account in every reply.
	reply.headers.set(ACCOUNT_HEADER, String(ann.id));
	reply.headers.set('date', new Date().toUTCString());
	return reply;
}) as typeof fetch;

const refresh = () => refreshSavedData(server);
const send = () => sendWaiting(server);

/** A refresh whose download says this about the last clear. */
const refreshWithClearTime = (workoutsClearedAt: unknown) =>
	refreshSavedData((async (path: string, init?: RequestInit) => {
		const download = await (await server(path, init)).json();
		return Response.json({ ...download, workoutsClearedAt });
	}) as typeof fetch);

/** Ann clears on another device. */
function clear(whatToClear: WhatToClear = 'onlyWorkouts') {
	vi.setSystemTime(CLEARED_AT);
	const result = clearTrainingData(db, signedInDevice(db, ann).cookies, whatToClear);
	expect(result).toEqual({ cleared: true });
}

async function useDeviceAs(user: User) {
	await updateOwner(String(user.id), await readOwner());
	await loadWorkouts();
}

async function reopenApp() {
	await workoutsSaved();
	await loadWorkouts();
}

const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

const sessionAt = (number: number, startedAt: Date): WorkoutSession => ({
	id: uuid(number),
	date: startedAt.toISOString().slice(0, 10),
	startedAt: startedAt.toISOString(),
	setupDay: 'push'
});

const setOf = (
	{ id: sessionId }: WorkoutSession,
	number: number,
	completedAt: Date
): WorkoutSet => ({
	id: uuid(number),
	sessionId,
	exercise: 'barbell-bench-press',
	equipment: 'barbell',
	position: 1,
	weightKg: 60,
	fullReps: 8,
	partialReps: 0,
	restPauseReps: 0,
	isWarmup: false,
	reachedFailure: false,
	setupRevision: 1,
	completedAt: completedAt.toISOString()
});

/** An old workout that was brought in from Strong, which has the same IDs each time. */
const LONG_AGO = at(-90_000);
const strongSession = { ...sessionAt(0, LONG_AGO), id: uuidFrom('made-up Strong workout') };
const strongSet = { ...setOf(strongSession, 0, LONG_AGO), id: uuidFrom('made-up Strong set') };
const importStrong = () => addWorkout(db, ann.id, strongSession, [strongSet]);
const correctStrongSet = (fullReps: number, editedAt: Date) =>
	storage.editSet(strongSession, { ...strongSet, fullReps }, editedAt);

const setsOnServer = () =>
	readHistory(db, ann.id, { from: '0000-01-01', to: '9999-12-31' }).flatMap(({ sets }) => sets);

/** Ann's sessions, sets and offers in the device's databases and localStorage, and everyone's unsent sets. */
async function keptOnDevice() {
	await workoutsSaved();
	const { entries } = await readPrivateData();
	const isPartOfWorkout = (key: string) =>
		['workout-in-progress', 'sessions/', 'sets/', 'offers/'].some((start) => key.startsWith(start));
	return {
		privateKeys: [...entries.keys()].filter(isPartOfWorkout),
		unsentIds: (await readUnsentSets()).map(({ id }) => id),
		localKeys: [...local.keys()]
	};
}

const NOTHING = { privateKeys: [], unsentIds: [], localKeys: [] };

/** Starts a workout from what was downloaded, and logs sets in it. */
function startWithSets(setCount: number) {
	const today = openToday(storage, savedTodayData(storage)!, new Date());
	startWorkout(storage, today.setupForNewWorkouts, 'push', new Date());
	const workout = new ActiveWorkout(
		storage,
		storage.readWorkout()!,
		storage.readSavedData()!,
		() => {}
	);
	for (let count = 0; count < setCount; count++) logSet(workout);
	return workout;
}

function logSet(workout: ActiveWorkout) {
	if (workout.needsStartingWeight) {
		workout.typedStartingWeight = '40';
		workout.giveStartingWeight();
	}
	vi.setSystemTime(Date.now() + 1000);
	workout.changes.onDone();
	expect(workout.problem).toBeNull();
}

/** Starts a workout on the one-page screen, as the button on Today does, and ticks its first sets. */
function startOnePageWithSets(setCount: number) {
	const { setupForNewWorkouts } = openToday(storage, savedTodayData(storage)!, new Date());
	const { revision, setup } = setupForNewWorkouts;
	const onePageSetup = {
		...setup,
		screens: { ...setup.screens, workoutStyle: 'one-page' as const }
	};
	const problem = tryToStartWorkout(storage, { revision, setup: onePageSetup }, 'push', new Date());
	expect(problem).toBeNull();
	const workout = openOnePage(storage);
	workout.typeStartingWeight(workout.exercises[0].key, '40');
	workout.giveStartingWeight(workout.exercises[0].key);
	for (let index = 0; index < setCount; index++) tick(workout, index);
	return workout;
}

function openOnePage(from: WorkoutStorage) {
	const inProgress = from.readWorkout()!;
	expect(inProgress.exercises).toBeDefined();
	return new OnePageWorkout(from, inProgress, from.readSavedData()!, () => {});
}

/** The same app in another tab, which shares only the device's storage. */
async function openOtherTab() {
	vi.resetModules();
	const tab = await import('#lib/workout/storage.ts');
	await tab.loadWorkouts();
	return { workoutsSaved: tab.workoutsSaved, storage: new tab.WorkoutStorage(ann.id) };
}

const rowOf = (workout: OnePageWorkout, index: number) => workout.exercises[0].rows[index];

/** Ticks a set of the first exercise, or takes its tick back. */
function tick(workout: OnePageWorkout, index: number) {
	vi.setSystemTime(Date.now() + 1000);
	const { id, isDone } = rowOf(workout, index);
	workout.toggleDone(id);
	expect(workout.problem).toBeNull();
	expect(rowOf(workout, index)).toMatchObject({ isDone: !isDone, problem: null });
}

test('the IDs that imports and agents make can be told from those that devices make', () => {
	expect(uuidFrom('anything')[14]).toBe('8');
	expect(crypto.randomUUID()[14]).toBe('4');
});

describe('a refresh after a clear', () => {
	test('drops the workout in progress, and every session and set from before', async () => {
		await refresh();
		// A workout that the server has, with a change to it that's waiting.
		const sent = sessionAt(1, at(-50));
		storage.saveSession(sent, { isConfirmed: false });
		storage.saveSet(setOf(sent, 11, at(-50)));
		storage.saveSet(setOf(sent, 12, at(-49)));
		await send();
		storage.editSet(sent, { ...setOf(sent, 12, at(-49)), fullReps: 9 }, at(-40));
		// One that was refused.
		const refused = sessionAt(2, at(-45));
		storage.saveSession(refused, { isConfirmed: false });
		storage.saveSet(setOf(refused, 21, at(-45)));
		await workoutsSaved();
		storage.refuseSent((await storage.startSending(uuid(21)))!, 'No');
		// One in progress.
		startWithSets(2);
		// A set that a closed tab left behind before it was in the queue.
		await workoutsSaved();
		const left = { set: setOf(sent, 13, at(-48)), session: sent };
		local.set(`ironaut-workouts/${ann.id}/sets/${left.set.id}`, JSON.stringify(left));
		const before = await keptOnDevice();
		expect(before.unsentIds).toHaveLength(4);
		expect(before.privateKeys).toContain('workout-in-progress');

		clear();
		await refresh();

		expect(await keptOnDevice()).toEqual(NOTHING);
		expect(storage.readWorkout()).toBeUndefined();
		expect(storage.readSessions()).toEqual([]);
		expect(storage.readSavedData()!.history).toEqual([]);
		await reopenApp();
		expect(storage.readSessions()).toEqual([]);
		await send();
		expect(setsOnServer()).toEqual([]);
	});

	test('drops what was done after it in a workout that started before', async () => {
		await refresh();
		const workout = startWithSets(2);
		await send();
		clear();
		vi.setSystemTime(at(5));
		workout.undoLastSet();
		logSet(workout);

		await refresh();
		expect(await keptOnDevice()).toEqual(NOTHING);
	});

	test('replaces the setup with the default one under its higher number', async () => {
		await refresh();
		expect(storage.readLastWorkingSetup()?.revision).toBe(1);
		clear('allTrainingData');
		await refresh();
		await reopenApp();
		expect(storage.readLastWorkingSetup()?.revision).toBe(2);
	});

	test('keeps a workout started since, with its unsent sets, and then sends it', async () => {
		await refresh();
		clear();
		vi.setSystemTime(at(5));
		startWithSets(2);
		const before = [storage.readWorkout(), storage.readSessions()];

		await refresh();
		await reopenApp();
		expect([storage.readWorkout(), storage.readSessions()]).toEqual(before);
		await send();
		expect(setsOnServer()).toHaveLength(2);
		expect(storage.countWaitingSets()).toBe(0);
	});

	test("keeps another account's unsent sets", async () => {
		const bens = new WorkoutStorage(ben.id);
		const session = sessionAt(3, at(-30));
		await useDeviceAs(ben);
		bens.saveSession(session, { isConfirmed: false });
		bens.saveSet(setOf(session, 31, at(-30)));
		await workoutsSaved();
		await useDeviceAs(ann);

		clear();
		await refresh();
		expect((await keptOnDevice()).unsentIds).toEqual([uuid(31)]);
		expect(bens.countWaitingSets()).toBe(1);
	});

	test('keeps a change made since to a workout that was imported again', async () => {
		importStrong();
		await refresh();
		correctStrongSet(3, at(-10));
		await send();
		expect(setsOnServer()).toMatchObject([{ fullReps: 3 }]);
		clear();
		importStrong();
		vi.setSystemTime(at(5));
		correctStrongSet(11, new Date());

		await refresh();
		expect(storage.readSets(strongSession.id)).toMatchObject([{ set: { fullReps: 11 } }]);
		await send();
		expect(setsOnServer()).toMatchObject([{ fullReps: 11 }]);

		// The downloaded history doesn't have it yet, so the device's own record is what's shown.
		await reopenApp();
		expect(storage.readSets(strongSession.id)).toMatchObject([
			{ isConfirmed: true, set: { fullReps: 11 } }
		]);
		await refresh();
		expect(storage.readSavedData()!.history).toMatchObject([{ sets: [{ fullReps: 11 }] }]);
	});

	test('drops a change from before to a workout that was imported again', async () => {
		importStrong();
		await refresh();
		correctStrongSet(3, at(-10));
		clear();
		importStrong();
		await refresh();
		await send();

		expect(await keptOnDevice()).toEqual(NOTHING);
		expect(setsOnServer()).toMatchObject([{ fullReps: 8 }]);
	});

	test('forgets the clear if the server has, as when a backup is restored', async () => {
		clear();
		await refresh();
		expect(storage.readWorkoutsClearedAt()).toBe(CLEARED_AT.toISOString());
		await refreshWithClearTime(null);
		expect(storage.readWorkoutsClearedAt()).toBeUndefined();
	});

	test('with an unreadable clear time drops nothing', async () => {
		await refresh();
		startWithSets(1);
		const before = await keptOnDevice();
		await refreshWithClearTime('soon');
		expect(await keptOnDevice()).toEqual(before);
	});
});

describe('something refused as cleared before the device has refreshed', () => {
	test('is dropped with its whole workout, and the rest is still sent', async () => {
		await refresh();
		startWithSets(3);
		clear();
		vi.setSystemTime(at(20));
		const later = sessionAt(4, at(10));
		storage.saveSession(later, { isConfirmed: false });
		storage.saveSet(setOf(later, 41, at(10)));
		await send();

		expect(storage.readRefusedSets()).toEqual([]);
		expect(storage.readWorkout()).toBeUndefined();
		expect(storage.readSessions().map(({ session }) => session.id)).toEqual([later.id]);
		expect((await keptOnDevice()).unsentIds).toEqual([]);
		expect(setsOnServer().map(({ id }) => id)).toEqual([uuid(41)]);
		// Both sessions were sent, and only the later one's set.
		expect(requests.filter((path) => path === '/api/v1/sessions')).toHaveLength(2);
		expect(requests.filter((path) => path === '/api/v1/sets')).toHaveLength(1);
	});

	test('ends a workout whose session the server had before', async () => {
		await refresh();
		const workout = startWithSets(1);
		await send();
		clear();
		vi.setSystemTime(at(5));
		const stopListening = onWorkoutStorageChange(() => workout.refresh());
		logSet(workout);
		await send();
		stopListening();

		expect(workout.isFinished).toBe(true);
		expect(await keptOnDevice()).toEqual(NOTHING);
		expect(setsOnServer()).toEqual([]);
	});

	test('is dropped if it is an old change, and the set stays as it was imported', async () => {
		importStrong();
		correctStrongSet(3, at(-10));
		clear();
		importStrong();
		await send();

		expect((await keptOnDevice()).unsentIds).toEqual([]);
		expect(storage.readRefusedSets()).toEqual([]);
		expect(setsOnServer()).toMatchObject([{ fullReps: 8 }]);
	});

	test('is dropped if it is a new change to an import that is gone', async () => {
		importStrong();
		clear();
		vi.setSystemTime(at(5));
		correctStrongSet(3, new Date());
		await send();

		expect((await keptOnDevice()).unsentIds).toEqual([]);
		expect(setsOnServer()).toEqual([]);
	});

	test('leaves nothing here if its set was confirmed just as it was cleared', async () => {
		await refresh();
		startWithSets(1);
		await send();
		const [{ sets }] = storage.readSessions();
		clear();
		await refresh();
		storage.confirmSent(sets[0], { set: sets[0].set, isRemoved: false });
		expect(await keptOnDevice()).toEqual(NOTHING);
	});
});

describe('a tab that has the cleared workout open', () => {
	test('cannot bring it back, whatever it saves before it notices', async () => {
		await refresh();
		startWithSets(1);
		await workoutsSaved();
		const other = await openOtherTab();
		const stale = other.storage.readWorkout()!;
		clear();
		vi.setSystemTime(at(5));

		const refreshed = refresh();
		other.storage.saveSession(stale.session, { isConfirmed: false });
		other.storage.saveWorkout(stale);
		other.storage.saveSet(setOf(stale.session, 51, at(5)));
		await refreshed;
		other.storage.saveWorkout(stale);
		await vi.waitFor(() => expect(other.storage.readWorkout()).toBeUndefined());
		await other.workoutsSaved();

		expect(await keptOnDevice()).toEqual(NOTHING);
		await reopenApp();
		expect(storage.readWorkout()).toBeUndefined();
		await send();
		expect(setsOnServer()).toEqual([]);
	});

	test('cannot leave a set waiting if the clear is saved first', async () => {
		await refresh();
		startWithSets(0);
		await workoutsSaved();
		const session = storage.readWorkout()!.session;
		// As another tab saves it, and before this one has been told.
		await writePrivateData(await readOwner(), (store) =>
			store.put(CLEARED_AT.toISOString(), 'workouts-cleared-at')
		);
		storage.saveSet(setOf(session, 51, at(5)));

		const { unsentIds, localKeys } = await keptOnDevice();
		expect([...unsentIds, ...localKeys]).toEqual([]);
		await vi.waitFor(() => expect(storage.countWaitingSets()).toBe(0));
	});

	test('does not replace a workout started since', async () => {
		await refresh();
		startWithSets(1);
		await workoutsSaved();
		const other = await openOtherTab();
		const stale = other.storage.readWorkout()!;
		clear();
		await refresh();
		vi.setSystemTime(at(5));
		startWithSets(1);
		const started = storage.readWorkout()!;
		await workoutsSaved();

		other.storage.saveWorkout(stale);
		await other.workoutsSaved();
		await reopenApp();
		expect(storage.readWorkout()).toEqual(started);
		await vi.waitFor(() => expect(other.storage.readWorkout()).toEqual(started));
	});
});

describe('a device whose clock is behind a clear it knows about', () => {
	beforeEach(async () => {
		clear();
		importStrong();
		await refresh();
		vi.setSystemTime(at(-30));
	});

	test('starts a workout after it, and everything in it is sent in order', async () => {
		const workout = startWithSets(3);
		workout.undoLastSet();
		logSet(workout);
		const [{ session, sets }] = storage.readSessions();
		const times = [session.startedAt, ...sets.map(({ set }) => set.completedAt)];
		expect(times[0] > CLEARED_AT.toISOString()).toBe(true);
		expect(new Set(times).size).toBe(4);
		expect(times).toEqual([...times].sort());

		await send();
		expect((await keptOnDevice()).unsentIds).toEqual([]);
		const sentSets = setsOnServer().filter(({ sessionId }) => sessionId === session.id);
		expect(sentSets.map(({ id }) => id)).toEqual(sets.map(({ set }) => set.id));
	});

	test('does so for a workout in any order too', async () => {
		const { setupForNewWorkouts } = openToday(storage, savedTodayData(storage)!, new Date());
		startUnplannedWorkout(storage, setupForNewWorkouts, new Date());
		const workout = new OpenWorkout(
			storage,
			storage.readWorkout()!,
			storage.readSavedData()!,
			() => {}
		);
		workout.addExercise('barbell-squat');
		const setIds = workout.exercises[0].sets.map(({ id }) => id);
		for (const id of setIds) {
			workout.enter(id, { weight: 50, fullReps: 5 });
			workout.markDone(id);
			expect(workout.problem).toBeNull();
		}
		await send();
		workout.undo(setIds[0]);
		workout.markDone(setIds[0]);
		await send();

		expect((await keptOnDevice()).unsentIds).toEqual([]);
		const squats = setsOnServer().filter(({ exercise }) => exercise === 'barbell-squat');
		expect(squats.map(({ id }) => id).sort()).toEqual([...setIds].sort());
	});

	test('can correct an old workout that was imported again', async () => {
		correctStrongSet(11, new Date());
		await send();
		expect((await keptOnDevice()).unsentIds).toEqual([]);
		expect(setsOnServer()).toMatchObject([{ fullReps: 11 }]);
	});
});

describe('a workout on the one-page screen', () => {
	test('is dropped by a refresh, with its ticked, unticked and typed sets', async () => {
		await refresh();
		const workout = startOnePageWithSets(3);
		tick(workout, 1);
		workout.typeReps(rowOf(workout, 3).id, '4');
		await send();
		tick(workout, 3);
		const before = await keptOnDevice();
		expect(before.privateKeys).toContain('workout-in-progress');
		expect(before.unsentIds).toHaveLength(1);

		clear();
		vi.setSystemTime(at(5));
		const stopListening = onWorkoutStorageChange(() => workout.refresh());
		await refresh();
		stopListening();

		expect(workout.isFinished).toBe(true);
		expect(await keptOnDevice()).toEqual(NOTHING);
		await reopenApp();
		expect(storage.readWorkout()).toBeUndefined();
		const today = openToday(storage, savedTodayData(storage)!, new Date());
		expect(today).toMatchObject({ dayInProgress: null, unsentSetCount: 0 });
		await send();
		expect(setsOnServer()).toEqual([]);
	});

	test('is dropped when the server refuses a set of it, before any refresh', async () => {
		await refresh();
		const workout = startOnePageWithSets(1);
		await send();
		clear();
		vi.setSystemTime(at(5));
		const stopListening = onWorkoutStorageChange(() => workout.refresh());
		tick(workout, 1);
		await send();
		stopListening();

		expect(workout.isFinished).toBe(true);
		expect(storage.readRefusedSets()).toEqual([]);
		expect(await keptOnDevice()).toEqual(NOTHING);
		expect(setsOnServer()).toEqual([]);
	});

	test('cannot be brought back by another tab that still has it open', async () => {
		await refresh();
		startOnePageWithSets(2);
		await workoutsSaved();
		const other = await openOtherTab();
		const stale = openOnePage(other.storage);
		clear();
		vi.setSystemTime(at(5));

		const refreshed = refresh();
		// Typing saves the workout, a tick taken back sends a change, and a tick sends a set.
		stale.typeReps(rowOf(stale, 2).id, '4');
		tick(stale, 1);
		tick(stale, 2);
		await refreshed;
		await vi.waitFor(() => expect(other.storage.readWorkout()).toBeUndefined());
		stale.addSet(stale.exercises[0].key);
		await other.workoutsSaved();

		expect(await keptOnDevice()).toEqual(NOTHING);
		await reopenApp();
		expect(storage.readWorkout()).toBeUndefined();
		await send();
		expect(setsOnServer()).toEqual([]);
	});

	test.each([
		['has not heard of the clear', false, 5],
		['knows of the clear but has a clock behind it', true, -30]
	])('is kept and sent whole if started since on a device that %s', async (_, knows, minutes) => {
		await refresh();
		clear();
		if (knows) await refresh();
		vi.setSystemTime(at(minutes));
		const workout = startOnePageWithSets(3);
		tick(workout, 0);
		tick(workout, 0);
		const before = [storage.readWorkout(), storage.readSessions()];

		await refresh();
		await reopenApp();
		expect([storage.readWorkout(), storage.readSessions()]).toEqual(before);
		await send();
		expect(storage.countWaitingSets()).toBe(0);
		const doneIds = [0, 1, 2].map((index) => rowOf(workout, index).id);
		const sentIds = setsOnServer().map(({ id }) => id);
		expect(sentIds.sort()).toEqual(doneIds.sort());
	});
});

describe('the offer to save a finished workout to the setup', () => {
	/** Removes a set that isn't ticked, ticks another, and finishes, so there's a change to offer. */
	function finishWithChange(workout: OnePageWorkout) {
		const { rows } = workout.exercises[0];
		tick(workout, rows.length - 2);
		workout.showPanel({ kind: 'set', setId: rows.at(-1)!.id });
		workout.remove();
		workout.finishAnyway();
	}

	test('is dropped by a refresh, and cannot be saved again', async () => {
		await refresh();
		finishWithChange(startOnePageWithSets(0));
		const [offer] = storage.readOffers();
		expect((await keptOnDevice()).privateKeys).toContain(`offers/${offer.id}`);

		clear();
		vi.setSystemTime(at(5));
		await refresh();
		expect(storage.readOffers()).toEqual([]);
		// As an open page does when a name is typed.
		storage.saveOffer({ ...offer, typedName: 'Arms' });

		expect(storage.readOffers()).toEqual([]);
		expect(await keptOnDevice()).toEqual(NOTHING);
	});

	test('cannot be made or kept by another tab that has not noticed the clear', async () => {
		await refresh();
		startOnePageWithSets(0);
		await workoutsSaved();
		const other = await openOtherTab();
		const stale = openOnePage(other.storage);
		clear();
		vi.setSystemTime(at(5));

		const refreshed = refresh();
		finishWithChange(stale);
		expect(other.storage.readOffers()).toHaveLength(1);
		await refreshed;
		await other.workoutsSaved();

		expect(await keptOnDevice()).toEqual(NOTHING);
		await reopenApp();
		expect(storage.readOffers()).toEqual([]);
	});

	test('is kept if its workout started since', async () => {
		await refresh();
		clear();
		vi.setSystemTime(at(5));
		finishWithChange(startOnePageWithSets(0));

		await refresh();
		await reopenApp();

		expect(storage.readOffers()).toHaveLength(1);
	});
});
