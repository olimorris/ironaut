// What a refresh keeps, and that workouts come out the same from it as from the server. The server's
// data, routes and database are the real ones.

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { WorkoutSet } from '#lib/history/index.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import { addAccount } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { setupRevisions } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { addEquipment, listEquipment } from '#lib/server/equipment/index.ts';
import { savePlates } from '#lib/server/equipment/plates.ts';
import { createCustomExercise } from '#lib/server/exercises/index.ts';
import { addSession, addSet, editSet } from '#lib/server/history/index.ts';
import { setWeightUnit } from '#lib/server/weight/unit.ts';
import { defaultSetup, heavyDutyExampleSetup, type Setup } from '#lib/setup/index.ts';
import { ActiveWorkout, type WorkoutData } from '#lib/workout/active-workout.svelte.ts';
import { loadWorkouts, workoutsSaved, WorkoutStorage } from '#lib/workout/storage.ts';
import { openToday, receiveTodayData, savedTodayData, startWorkout } from '#lib/workout/today.ts';
import { toTodayData, type TodayPageData } from '#lib/workout/today/screen.ts';
import { load as loadToday } from '../../routes/+page.server.ts';
import { GET as getDownload } from '../../routes/api/v1/offline/+server.ts';
import { load as loadWorkout } from '../../routes/workout/+page.server.ts';
import { NOBODY } from './format.ts';
import { refreshSavedData } from './refresh.ts';
import { readOwner, updateOwner, writePrivateData } from './store.ts';

let db: Db;
let ann: User;
let ben: User;
let signedIn: User;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 31, 12) });
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	db = createTestDb();
	ann = signedIn = await addAccount(db, 'Ann');
	ben = await addAccount(db, 'Ben');
	const local = new Map<string, string>();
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
	await signIn(ann);
	return async () => {
		await workoutsSaved();
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	};
});

/** What the service worker does once a reply names someone else, or nobody. */
async function nameOwner(account: string) {
	await updateOwner(account, await readOwner());
	await reopenApp();
}

async function signIn(user: User) {
	signedIn = user;
	await nameOwner(String(user.id));
}

async function reopenApp() {
	await workoutsSaved();
	await loadWorkouts();
}

const askServer = async () =>
	(await getDownload({ locals: { user: signedIn } } as never)) as Response;
const refresh = (answer: () => Promise<Response> = askServer) => refreshSavedData(answer);

const storage = (user = ann) => new WorkoutStorage(user.id);

async function pageData<T>(load: (event: never) => unknown): Promise<T> {
	return structuredClone(await load({ locals: { user: signedIn } } as never)) as T;
}

/** Opens Today with a connection, which also updates the device. */
async function onlineToday() {
	const data = toTodayData(await pageData<TodayPageData>(loadToday));
	receiveTodayData(storage(), data);
	return openToday(storage(), data, new Date());
}

const offlineToday = () => openToday(storage(), savedTodayData(storage())!, new Date());

const openWith = (data: WorkoutData) =>
	new ActiveWorkout(storage(), storage().readWorkout()!, data, () => {});
const onlineWorkout = async () => openWith(await pageData<WorkoutData>(loadWorkout));
const offlineWorkout = () => openWith(storage().readSavedData()!);

function startOffline(day = offlineToday().nextDay.key) {
	startWorkout(storage(), offlineToday().setupForNewWorkouts, day, new Date());
}

function useSetup(setup: unknown, revision: number) {
	db.insert(setupRevisions)
		.values({ userId: ann.id, revision, setup: setup as Setup })
		.run();
}

/** Sessions stored on the server so far, each a day after the last. */
let sessionCount = 0;
beforeEach(() => void (sessionCount = 0));

const annsEquipment = (type: string) =>
	listEquipment(db, ann.id).find((piece) => piece.type === type)!.id;

/** Puts a session on the server, with one set unless it says otherwise. */
function storeSession(set: Partial<WorkoutSet> = {}, setupDay = 'push') {
	const startedAt = new Date(Date.UTC(2026, 0, 1 + sessionCount++, 10)).toISOString();
	const session = {
		id: crypto.randomUUID(),
		date: startedAt.slice(0, 10),
		startedAt,
		setupDay
	};
	addSession(db, ann.id, session);
	addSet(db, ann.id, {
		id: crypto.randomUUID(),
		sessionId: session.id,
		exercise: 'barbell-bench-press',
		equipment: annsEquipment('barbell'),
		position: 1,
		weightKg: 60,
		fullReps: 8,
		partialReps: 0,
		restPauseReps: 0,
		isWarmup: false,
		reachedFailure: false,
		setupRevision: 1,
		completedAt: startedAt,
		...set
	});
}

/** The default setup, with these rules for everything. */
function setupWithRules(rules: Setup['progression'][string]): Setup {
	const progression = Object.fromEntries(
		Object.keys(defaultSetup.progression).map((name) => [name, rules])
	);
	return { ...defaultSetup, progression };
}

/** Checks that the workout is drawn the same from the saved data, and returns its values. */
async function sameValuesOffline(change: (workout: ActiveWorkout) => void = () => {}) {
	const [online, offline] = [await onlineWorkout(), offlineWorkout()];
	change(online);
	change(offline);
	expect(offline.values).toEqual(online.values);
	expect(offline.equipmentId).toBe(online.equipmentId);
	return offline.values;
}

/** Starts the day offline and logs one set, which the server then gets if `isSent`. */
function logOneSetOffline({ isSent }: { isSent: boolean }) {
	startOffline();
	const workout = offlineWorkout();
	if (workout.needsStartingWeight) {
		workout.typedStartingWeight = '40';
		workout.giveStartingWeight();
	}
	vi.setSystemTime(Date.now() + 60_000);
	workout.changes.onDone();
	workout.finishEarly();
	const [entry] = storage()
		.readSessions()
		.filter(({ sets }) => sets.some(({ isConfirmed }) => !isConfirmed));
	if (isSent) {
		addSession(db, ann.id, entry.session);
		storage().saveSession(entry.session, { isConfirmed: true });
		addSet(db, ann.id, entry.sets[0].set);
		storage().confirmSent(entry.sets[0]);
	}
	return entry.sets[0].set;
}

describe('the same offline as online', () => {
	test('a target from a rule that uses `declines`, and its warm-ups', async () => {
		useSetup(
			setupWithRules([
				{ when: { declines: 3 }, then: { weight: { reduce: 10 } } },
				{ then: { weight: 'increase' } }
			]),
			2
		);
		for (const fullReps of [10, 9, 8, 7]) storeSession({ weightKg: 100, fullReps });
		await refresh();
		startOffline('push');

		const values = await sameValuesOffline();
		expect(values.targetWeight).toBe(90);
		expect(values.warmupSets.length).toBeGreaterThan(0);
	});

	test('a target from a rule that uses `sessionsAtWeight`, however many it asks for', async () => {
		useSetup(
			setupWithRules([
				{ when: { sessionsAtWeight: 40 }, then: { weight: 'increase' } },
				{ then: { weight: 'hold' } }
			]),
			2
		);
		for (let count = 0; count < 40; count++) storeSession();
		await refresh();
		startOffline('push');

		expect((await sameValuesOffline()).targetWeight).toBe(62.5);
	});

	test('an exercise last done long before the most recent sessions, swapped in', async () => {
		const machine = annsEquipment('machine');
		storeSession({ exercise: 'machine-chest-press', equipment: machine, weightKg: 45 });
		for (let count = 0; count < 100; count++) storeSession({ weightKg: 60 + (count % 2) * 5 });
		await refresh();
		expect(storage().readSavedData()!.history.length).toBeLessThan(40);
		startOffline('push');

		const values = await sameValuesOffline((workout) =>
			workout.swapExercise('machine-chest-press')
		);
		expect(values.targetWeight).toBe(45);
	});

	test('the next day, rest advice and unit', async () => {
		useSetup({ ...defaultSetup, programme: { ...defaultSetup.programme, minRestDays: 400 } }, 2);
		setWeightUnit(db, ann.id, 'lb');
		for (const day of ['push', 'pull']) storeSession({}, day);
		await refresh();

		const offline = offlineToday();
		expect(offline).toEqual(await onlineToday());
		expect(offline.nextDay.key).toBe('legs');
		expect(offline.shortRest).not.toBeNull();
		startOffline('push');
		expect((await sameValuesOffline()).unit).toBe('lb');
	});

	test('Today says so when the latest setup is broken', async () => {
		useSetup(heavyDutyExampleSetup, 2);
		await refresh();
		useSetup({ ...heavyDutyExampleSetup, progression: {} }, 3);
		await refresh();

		expect(offlineToday()).toMatchObject({
			isReceivedSetupBroken: true,
			setupForNewWorkouts: { revision: 2 }
		});
		expect(offlineToday()).toEqual(await onlineToday());
	});
});

describe('sets logged on this device', () => {
	beforeEach(async () => {
		useSetup({ ...heavyDutyExampleSetup, programme: heavyDutyExampleSetup.programme }, 2);
		await refresh();
	});

	test('count before they are sent', async () => {
		const { rotation } = heavyDutyExampleSetup.programme;
		logOneSetOffline({ isSent: false });
		await reopenApp();
		expect(offlineToday()).toMatchObject({ unsentSetCount: 1, nextDay: { key: rotation[1] } });

		startOffline(rotation[0]);
		expect(offlineWorkout().values).toMatchObject({ targetWeight: 40, aimReps: 7 });
	});

	test('count once when the download has them too', async () => {
		const [day] = heavyDutyExampleSetup.programme.rotation;
		logOneSetOffline({ isSent: true });
		await refresh();
		expect(storage().readSavedData()!.history).toHaveLength(1);
		expect(storage().readSessions()).toHaveLength(1);

		startOffline(day);
		const { previousSessions } = await sameValuesOffline();
		expect(previousSessions).toHaveLength(1);
		expect(previousSessions[0].sets).toHaveLength(1);
	});

	test('stop counting offline once they are removed in History', async () => {
		const [day] = heavyDutyExampleSetup.programme.rotation;
		const set = logOneSetOffline({ isSent: true });
		await refresh();
		const editedAt = new Date().toISOString();
		editSet(db, ann.id, { id: crypto.randomUUID(), editedAt, isRemoved: true, set });
		await refresh();

		expect(offlineToday().nextDay.key).toBe(day);
		startOffline(day);
		expect(offlineWorkout().needsStartingWeight).toBe(true);
	});

	test.each([
		['a second after they were confirmed', 1000, 0],
		['less than a second after, so it may not have them yet', 999, 1]
	])('and then removed elsewhere, in a Today read %s', async (_, laterMs, nextIndex) => {
		const { rotation } = heavyDutyExampleSetup.programme;
		const set = logOneSetOffline({ isSent: false });
		const [{ session, sets }] = storage().readSessions();
		addSession(db, ann.id, session);
		addSet(db, ann.id, set);
		storage().saveSession(session, { isConfirmed: true });
		const confirmedAt = new Date().toISOString();
		storage().confirmSent(sets[0], { set, isRemoved: false, confirmedAt });
		const removal = { id: crypto.randomUUID(), editedAt: confirmedAt, isRemoved: true, set };
		editSet(db, ann.id, removal);

		vi.setSystemTime(Date.now() + laterMs);
		const view = await onlineToday();
		// It's still on the device, because the downloaded copy is from before.
		expect(storage().readSessions()).toHaveLength(1);
		expect(view.nextDay.key).toBe(rotation[nextIndex]);
		if (nextIndex === 0) expect(view.shortRest).toBeNull();
		else expect(view.shortRest).not.toBeNull();
	});

	test('are still there offline if Today loads and then the refresh fails', async () => {
		const { rotation } = heavyDutyExampleSetup.programme;
		logOneSetOffline({ isSent: true });
		await onlineToday();
		await refresh(async () => new Response(null, { status: 500 }));
		await reopenApp();
		expect(offlineToday().nextDay.key).toBe(rotation[1]);

		// Once a refresh has the workout, the device's own record of it isn't needed.
		await refresh();
		await onlineToday();
		await reopenApp();
		expect(storage().readSessions()).toEqual([]);
		expect(offlineToday().nextDay.key).toBe(rotation[1]);
	});
});

describe('a refresh', () => {
	test.each([
		['has no connection', () => Promise.reject(new TypeError('Failed to fetch'))],
		['gets an error', async () => new Response('Broken', { status: 500 })],
		['is cut short', async () => new Response('{"accountId":1,"currentSetup":')],
		[
			'has parts missing',
			async () => Response.json({ ...(await (await askServer()).json()), history: undefined })
		],
		[
			'has no plates',
			async () => Response.json({ ...(await (await askServer()).json()), platesKg: undefined })
		]
	])('that %s leaves the copy from before', async (_, answer) => {
		storeSession();
		await refresh();
		const before = storage().readSavedData();
		storeSession();
		await refresh(answer);
		await reopenApp();

		expect(before?.history).toHaveLength(1);
		expect(storage().readSavedData()).toEqual(before);
		expect(offlineToday().nextDay.key).toBe('pull');
	});

	test('keeps the plates and bar weights', async () => {
		const weights = { listKg: [10, 20] };
		addEquipment(db, ann.id, { name: 'Short bar', type: 'barbell', weights, barKg: 10 });
		savePlates(db, ann.id, [10, 2.5]);
		await refresh();
		await reopenApp();

		const saved = storage().readSavedData()!;
		expect(saved.platesKg).toEqual([10, 2.5]);
		const barWeights = saved.equipment.map(({ type, barKg }) => [type, barKg]);
		expect(barWeights).toContainEqual(['barbell', 20]);
		expect(barWeights).toContainEqual(['barbell', 10]);
		expect(barWeights).toContainEqual(['cable', undefined]);
	});

	test('that the device has no room for leaves the copy from before', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await refresh();
		const before = storage().readSavedData();
		storeSession();
		const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
			throw new DOMException('Full', 'QuotaExceededError');
		});
		await refresh();
		put.mockRestore();
		await reopenApp();
		expect(storage().readSavedData()).toEqual(before);
	});

	test('replaces a copy in format 1, which is ignored until then', async () => {
		await refresh();
		// Today looks in the copy for a finished workout that the server has.
		logOneSetOffline({ isSent: true });
		await workoutsSaved();
		// As the version before wrote it.
		const { changeIdsConfirmedBefore, ...rest } = storage().readSavedData()!;
		const data = { ...rest, setIdsConfirmedBefore: changeIdsConfirmedBefore };
		await writePrivateData(await readOwner(), (store) => {
			store.put({ format: 1, data }, 'saved-data');
		});
		await reopenApp();

		expect(storage().readSavedData()).toBeUndefined();
		expect((await onlineToday()).nextDay.key).toBe('pull');
		await refresh();
		expect(storage().readSavedData()!.history).toHaveLength(1);
		expect(offlineToday().nextDay.key).toBe('pull');
	});

	test('changes no unsent set, and nothing about the workout in progress', async () => {
		await refresh();
		logOneSetOffline({ isSent: false });
		startOffline();
		const workout = offlineWorkout();
		workout.typedStartingWeight = '55';
		workout.giveStartingWeight();
		workout.changes.onDone();
		workout.changes.onRepsChange(3);
		await reopenApp();
		const [sessions, inProgress] = [storage().readSessions(), storage().readWorkout()];

		useSetup(heavyDutyExampleSetup, 2);
		storeSession();
		await refresh();
		await reopenApp();
		expect(storage().readSessions()).toEqual(sessions);
		expect(storage().readWorkout()).toEqual(inProgress);
		expect(storage().readSavedData()!.history).toHaveLength(1);
	});

	test('brings a new setup, which only the next workout uses', async () => {
		useSetup(defaultSetup, 1);
		await refresh();
		startOffline();
		useSetup(heavyDutyExampleSetup, 2);
		await refresh();
		await reopenApp();

		const workout = offlineWorkout();
		workout.typedStartingWeight = '40';
		workout.giveStartingWeight();
		workout.changes.onDone();
		expect(storage().readSessions()[0].sets[0].set.setupRevision).toBe(1);
		workout.finishEarly();

		startOffline(offlineToday().otherDays[0].key);
		expect(storage().readWorkout()).toMatchObject({ revision: 2, setup: heavyDutyExampleSetup });
	});

	test('ignores a broken setup, and saves the rest', async () => {
		useSetup(defaultSetup, 1);
		await refresh();
		useSetup({ ...defaultSetup, progression: {} }, 2);
		addEquipment(db, ann.id, { name: 'New bar', type: 'barbell', weights: { listKg: [20] } });
		storeSession();
		await refresh();
		await reopenApp();

		expect(storage().readLastWorkingSetup()).toEqual({ revision: 1, setup: defaultSetup });
		const saved = storage().readSavedData()!;
		expect(saved.equipment.map(({ name }) => name)).toContain('New bar');
		expect(saved.history).toHaveLength(1);
	});

	/** Makes a setup whose first exercise was only just added. */
	function useNewCustomExercise() {
		const added = createCustomExercise(db, ann.id, {
			requestId: crypto.randomUUID(),
			name: 'Garage press',
			equipment: 'barbell',
			mainMuscles: ['chest'],
			secondaryMuscles: []
		});
		if (!('exercise' in added)) throw new Error('The exercise was refused');
		const setup = structuredClone(defaultSetup);
		setup.programme.days.push.exercises[0].exercise = added.exercise.id;
		useSetup(setup, 2);
	}

	test('accepts a setup that uses an exercise added since the last one', async () => {
		useSetup(defaultSetup, 1);
		await refresh();
		useNewCustomExercise();
		await refresh();

		expect(storage().readLastWorkingSetup()?.revision).toBe(2);
		expect(offlineToday().nextDay.exerciseNames[0]).toBe('Garage press');
	});

	test('that fails after Today got such a setup leaves one that works offline', async () => {
		useSetup(heavyDutyExampleSetup, 1);
		await refresh();
		useNewCustomExercise();
		await onlineToday();
		await refresh(() => Promise.reject(new TypeError('Failed to fetch')));

		expect(offlineToday()).toMatchObject({
			isReceivedSetupBroken: false,
			setupForNewWorkouts: { revision: 1, setup: heavyDutyExampleSetup }
		});
	});

	test('asked for during another runs after it', async () => {
		let requestCount = 0;
		const answer = () => {
			requestCount++;
			return askServer();
		};
		const first = refresh(answer);
		storeSession();
		await Promise.all([first, refresh(answer), refresh(answer)]);

		expect(requestCount).toBe(2);
		expect(storage().readSavedData()!.history).toHaveLength(1);
	});
});

describe('when the account changes', () => {
	function fillAnnsAccount() {
		useSetup({ ...heavyDutyExampleSetup, name: "Ann's setup" }, 1);
		setWeightUnit(db, ann.id, 'lb');
		storeSession();
	}

	test("the previous person's data goes", async () => {
		fillAnnsAccount();
		await refresh();
		expect(storage().readSavedData()?.weightUnit).toBe('lb');
		await signIn(ben);
		expect(savedTodayData(storage(ann))).toBeUndefined();
		expect(storage(ann).readLastWorkingSetup()).toBeUndefined();

		await refresh();
		expect(storage(ben).readSavedData()).toMatchObject({ weightUnit: 'kg', history: [] });
		await signIn(ann);
		expect(storage(ann).readSavedData()).toBeUndefined();
	});

	test.each([
		['someone else signs in', () => signIn(ben)],
		['they sign out', () => nameOwner(NOBODY)],
		[
			'they sign out and in again',
			async () => {
				await nameOwner(NOBODY);
				await signIn(ann);
			}
		]
	])('a refresh that began before %s saves nothing', async (_, change) => {
		fillAnnsAccount();
		vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
		await refresh(async () => {
			const late = await askServer();
			await change();
			return late;
		});
		await reopenApp();

		for (const user of [ann, ben]) {
			expect(storage(user).readSavedData()).toBeUndefined();
			expect(storage(user).readLastWorkingSetup()).toBeUndefined();
		}
	});
});
