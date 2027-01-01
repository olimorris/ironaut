// What each answer to a send leaves on the device, with the real routes and database. `sending.test.ts`
// does the same in a browser.

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { WorkoutSession, WorkoutSet } from '#lib/history/index.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import { addAccount } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { editSet, readHistory } from '#lib/server/history/index.ts';
import { defaultSetup } from '#lib/setup/index.ts';
import {
	loadWorkouts,
	onWorkoutStorageChange,
	workoutsSaved,
	WorkoutStorage,
	type WorkoutInProgress
} from '#lib/workout/storage.ts';
import { POST as postSession } from '../../routes/api/v1/sessions/+server.ts';
import { POST as postSet } from '../../routes/api/v1/sets/+server.ts';
import { POST as postEdit } from '../../routes/api/v1/sets/edits/+server.ts';
import { GET as getAccount } from '../../routes/workout/account/+server.ts';
import { announceDeviceChange } from './changes.ts';
import { connection } from './connection.svelte.ts';
import { ACCOUNT_HEADER, NOBODY } from './format.ts';
import { readUnsentSets } from './queue.ts';
import { sendWaiting } from './send.ts';
import { readOwner, readPrivateData, updateOwner } from './store.ts';

let db: Db;
let ann: User;
let storage: WorkoutStorage;
/** Each request's path and body. */
let requests: { path: string; body: { id?: string; isRemoved?: boolean } }[];
/** Answers in place of the server, or throws. Undefined lets the real route answer. */
let intercept: (path: string, body: string) => Response | undefined;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(async () => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	db = createTestDb();
	ann = await addAccount(db, 'Ann');
	requests = [];
	intercept = () => undefined;
	connection.isOffline = false;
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
	await updateOwner(String(ann.id), await readOwner());
	await loadWorkouts();
	storage = new WorkoutStorage(ann.id);
	return async () => {
		await workoutsSaved();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	};
});

const routes: Record<string, (event: never) => unknown> = {
	'/workout/account': getAccount,
	'/api/v1/sessions': postSession,
	'/api/v1/sets': postSet,
	'/api/v1/sets/edits': postEdit
};

/** Names the account, as the hook does on every reply. */
function fromIronaut(reply: Response) {
	reply.headers.set(ACCOUNT_HEADER, String(ann.id));
	return reply;
}

const server = (async (path: string, init: RequestInit = {}) => {
	const body = String(init.body ?? '{}');
	requests.push({ path, body: JSON.parse(body) });
	const intercepted = intercept(path, body);
	if (intercepted) return intercepted;
	const request = new Request(`http://localhost${path}`, init);
	return fromIronaut((await routes[path]({ locals: { user: ann }, request } as never)) as Response);
}) as typeof fetch;

const send = () => sendWaiting(server);
const sentPaths = () => requests.map(({ path }) => path);

const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const at = (minute: number) => new Date(Date.UTC(2026, 11, 30, 10, minute));

const session: WorkoutSession = {
	id: uuid(1),
	date: '2026-12-30',
	startedAt: at(0).toISOString(),
	setupDay: 'push'
};
const laterSession = { ...session, id: uuid(2), startedAt: at(30).toISOString() };

const setNumber = (number: number, { id: sessionId } = session): WorkoutSet => ({
	id: uuid(100 + number),
	sessionId,
	exercise: 'barbell-bench-press',
	equipment: 'barbell',
	position: 1,
	weightKg: 60,
	fullReps: number,
	partialReps: 0,
	restPauseReps: 0,
	isWarmup: false,
	reachedFailure: false,
	setupRevision: 1,
	completedAt: at(number).toISOString()
});

function log(...sets: WorkoutSet[]) {
	for (const startedSession of [session, laterSession]) {
		storage.saveSession(startedSession, { isConfirmed: false });
	}
	for (const set of sets) storage.saveSet(set);
}

const storedReps = () =>
	readHistory(db, ann.id, { from: '0000-01-01', to: '9999-12-31' }).flatMap(({ sets }) =>
		sets.map(({ fullReps }) => fullReps)
	);

/** The server stores what's sent to this path, and its answer never arrives. */
async function loseAnswerFrom(path: string) {
	intercept = (sentTo, body) => {
		if (sentTo !== path) return undefined;
		const request = new Request(`http://localhost${path}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body
		});
		void routes[path]({ locals: { user: ann }, request } as never);
		throw new TypeError('Failed to fetch');
	};
	await send();
	intercept = () => undefined;
}

describe('an answer that is not a refusal', () => {
	test.each([
		["Ironaut's own error", () => fromIronaut(Response.json({ message: 'x' }, { status: 500 }))],
		["a proxy's error", () => new Response('<h1>Bad gateway</h1>', { status: 502 })],
		["a proxy's 400", () => Response.json({ message: 'Bad request' }, { status: 400 })],
		["a proxy's page", () => new Response('<h1>Sign in to Wi-Fi</h1>')],
		['a redirect', () => new Response(null, { status: 302, headers: { location: '/' } })],
		[
			'a timeout',
			() => {
				throw new DOMException('Timed out', 'TimeoutError');
			}
		]
	])('%s leaves the set waiting', async (_, answer) => {
		log(setNumber(1));
		intercept = (path) => (path === '/api/v1/sets' ? answer() : undefined);
		await send();

		expect(storage.countWaitingSets()).toBe(1);
		expect(storage.readRefusedSets()).toEqual([]);
		intercept = () => undefined;
		await send();
		expect(storedReps()).toEqual([1]);
		expect(storage.countWaitingSets()).toBe(0);
	});

	test("a proxy's page in place of who's signed in counts as no connection", async () => {
		log(setNumber(1));
		intercept = () => new Response('<h1>Sign in to Wi-Fi</h1>');
		await send();

		expect(connection.isOffline).toBe(true);
		expect(sentPaths()).toEqual(['/workout/account']);
	});

	test('one set that the server fails on does not hold up the rest', async () => {
		log(setNumber(1), setNumber(2));
		intercept = (path, body) =>
			path === '/api/v1/sets' && JSON.parse(body).fullReps === 1
				? fromIronaut(new Response(null, { status: 500 }))
				: undefined;
		await send();

		expect(storedReps()).toEqual([2]);
		expect(storage.countWaitingSets()).toBe(1);
	});
});

describe('a refusal', () => {
	const refusal = (message: string) => fromIronaut(Response.json({ message }, { status: 400 }));

	test('of a set keeps it with the reason until the person sends it again', async () => {
		log(setNumber(1), setNumber(2));
		intercept = (path, body) =>
			path === '/api/v1/sets' && JSON.parse(body).fullReps === 1 ? refusal('No') : undefined;
		await send();
		await send();
		expect(storedReps()).toEqual([2]);
		expect(storage.countWaitingSets()).toBe(0);
		expect(storage.readRefusedSets()).toMatchObject([{ id: uuid(101), refusal: 'No' }]);
		expect(requests.filter(({ body }) => body.id === uuid(101))).toHaveLength(1);

		await workoutsSaved();
		await loadWorkouts();
		expect(storage.readRefusedSets()).toHaveLength(1);
		intercept = () => undefined;
		storage.retryRefused(uuid(101));
		await send();
		expect(storedReps()).toEqual([1, 2]);
		expect(storage.readRefusedSets()).toEqual([]);
	});

	test('of a session holds back its own sets, and no others', async () => {
		log(setNumber(1), setNumber(2), setNumber(3, laterSession));
		intercept = (path, body) =>
			path === '/api/v1/sessions' && JSON.parse(body).id === session.id
				? refusal('Not that day')
				: undefined;
		await send();

		expect(storedReps()).toEqual([3]);
		expect(storage.readRefusedSets().map(({ refusal }) => refusal)).toEqual([
			'Not that day',
			'Not that day'
		]);
	});

	test('of an edit can be discarded, and the set stays as the server has it', async () => {
		log(setNumber(1));
		await send();
		storage.editSet(session, { ...setNumber(1), fullReps: 9 }, at(40));
		intercept = (path) => (path === '/api/v1/sets/edits' ? refusal('No') : undefined);
		await send();
		storage.discardRefused(uuid(101));
		await workoutsSaved();

		expect(await readUnsentSets()).toEqual([]);
		expect(storage.readSets(session.id)).toMatchObject([
			{ isConfirmed: true, set: { fullReps: 1 } }
		]);
		expect(storedReps()).toEqual([1]);
	});

	test('of a new set is over once it is corrected, which is not an edit to the server', async () => {
		log(setNumber(1));
		intercept = (path) => (path === '/api/v1/sets' ? refusal('No') : undefined);
		await send();
		intercept = () => undefined;
		storage.editSet(session, { ...setNumber(1), fullReps: 9 }, at(40));
		await send();

		expect(storedReps()).toEqual([9]);
		expect(sentPaths()).not.toContain('/api/v1/sets/edits');
	});
});

describe('a change to a set', () => {
	test('that was never sent is made on the device alone', async () => {
		log(setNumber(1), setNumber(2));
		await workoutsSaved();
		storage.editSet(session, { ...setNumber(1), fullReps: 9 }, at(40));
		storage.removeSet(session, setNumber(2), at(41));
		expect(storage.countWaitingSets()).toBe(1);
		await send();

		expect(storedReps()).toEqual([9]);
		expect(requests.filter(({ body }) => body.isRemoved)).toEqual([]);
	});

	test.each(['/api/v1/sets', '/api/v1/sets/edits'])(
		'is sent as an edit once an answer from %s was lost, at the time it was made',
		async (path) => {
			log(setNumber(1));
			if (path === '/api/v1/sets/edits') {
				await send();
				storage.editSet(session, { ...setNumber(1), fullReps: 8 }, at(39));
			}
			await loseAnswerFrom(path);
			storage.editSet(session, { ...setNumber(1), fullReps: 9 }, at(40));
			await send();

			expect(storedReps()).toEqual([9]);
			expect(storage.countWaitingSets()).toBe(0);
			expect(requests.at(-1)?.body).toMatchObject({ editedAt: at(40).toISOString() });
		}
	);

	test('that was removed can be put back, before and after the removal is sent', async () => {
		log(setNumber(1));
		await send();
		storage.removeSet(session, setNumber(1), at(40));
		// Even if the clock has gone back since.
		storage.editSet(session, setNumber(1), at(20));
		await send();
		expect(storedReps()).toEqual([1]);

		storage.removeSet(session, setNumber(1), at(41));
		await send();
		expect(storedReps()).toEqual([]);
		storage.editSet(session, setNumber(1), at(42));
		await send();
		expect(storedReps()).toEqual([1]);
	});

	test('that lost to a later one leaves the device with what the server has', async () => {
		log(setNumber(1));
		await send();
		const later = { ...setNumber(1), fullReps: 12 };
		editSet(db, ann.id, {
			id: uuid(900),
			editedAt: at(50).toISOString(),
			isRemoved: false,
			set: later
		});
		storage.editSet(session, { ...setNumber(1), fullReps: 9 }, at(40));
		await send();

		expect(storedReps()).toEqual([12]);
		expect(storage.readSets(session.id)).toMatchObject([{ set: { fullReps: 12 } }]);
	});
});

describe("while another account's change waits to learn whose device it is", () => {
	const BOB = 1000;
	const bobsStorage = new WorkoutStorage(BOB);
	/** Answers the requests to `/health` that are waiting, and later ones. Null is no connection. */
	let answerWho: (account: string | null) => void;

	beforeEach(() => {
		const answer = new Promise<string | null>((done) => (answerWho = done));
		vi.stubGlobal('fetch', async () => {
			const account = await answer;
			if (account === null) throw new TypeError('Failed to fetch');
			return new Response('ok', { headers: { [ACCOUNT_HEADER]: account } });
		});
		// Every change has to settle before the next test.
		return () => answerWho(String(ann.id));
	});

	const workoutAt = (weightKg: number): WorkoutInProgress => ({
		session,
		setup: defaultSetup,
		revision: 1,
		startingWeightsKg: {},
		typedStartingWeight: null,
		enteredSet: {
			position: 1,
			setNumber: 1,
			weightKg,
			fullReps: 8,
			partialReps: 0,
			restPauseReps: 0
		},
		timerStartPressedAt: {},
		swappedInExerciseIds: {},
		pickedEquipmentIds: {}
	});

	const savedWorkout = async () => (await readPrivateData()).entries.get('workout-in-progress');
	const savedSetKeys = async () =>
		[...(await readPrivateData()).entries.keys()].filter((key) => key.startsWith('sets/'));

	/** Puts a set of Bob's in the queue, and then has the server confirm it. */
	function confirmBobsSet() {
		bobsStorage.saveSession(session, { isConfirmed: false });
		bobsStorage.saveSet(setNumber(1));
		bobsStorage.confirmSent({ set: setNumber(1), isConfirmed: false });
	}

	async function expectAnnsChangesSaved() {
		storage.saveWorkout(workoutAt(62.5));
		await vi.waitFor(async () => expect(await savedWorkout()).toEqual(workoutAt(62.5)));
		storage.endWorkout();
		await vi.waitFor(async () => expect(await savedWorkout()).toBeUndefined());
	}

	test("the owner's typed weight and finishing early are saved", async () => {
		confirmBobsSet();
		await expectAnnsChangesSaved();
		expect(await savedSetKeys()).toEqual([]);
	});

	test('so they are between two times that the server cannot be reached', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			confirmBobsSet();
			answerWho(null);
			await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1));
			await expectAnnsChangesSaved();

			vi.stubGlobal('fetch', async () => {
				return new Response('ok', { headers: { [ACCOUNT_HEADER]: String(BOB) } });
			});
			await vi.advanceTimersByTimeAsync(5000);
		} finally {
			vi.useRealTimers();
		}
		await workoutsSaved();
		expect(await savedSetKeys()).toEqual([`sets/${uuid(101)}`]);
	});

	test('its own later changes are saved after it, in order, once the device is theirs', async () => {
		const put = vi.spyOn(IDBObjectStore.prototype, 'put');
		confirmBobsSet();
		bobsStorage.saveWorkout(workoutAt(40));
		bobsStorage.saveWorkout(workoutAt(50));
		await expectAnnsChangesSaved();
		put.mockClear();
		answerWho(String(BOB));
		await workoutsSaved();

		expect(put.mock.calls.map(([, key]) => key).filter((key) => key !== 'owner')).toEqual([
			`sessions/${session.id}`,
			// The queue's entries have their key inside them.
			undefined,
			`sets/${uuid(101)}`,
			'workout-in-progress',
			'workout-in-progress'
		]);
		expect(await savedWorkout()).toEqual(workoutAt(50));
		expect(await readUnsentSets()).toEqual([]);
	});

	test.each([
		["the owner's", () => String(ann.id)],
		["nobody's", () => NOBODY]
	])('it is refused if the device turns out to be %s', async (_, account) => {
		confirmBobsSet();
		bobsStorage.saveWorkout(workoutAt(40));
		answerWho(account());
		await workoutsSaved();

		expect(await savedSetKeys()).toEqual([]);
		expect(await savedWorkout()).toBeUndefined();
		// The server has it, so it's no longer waiting.
		expect(await readUnsentSets()).toEqual([]);
		await vi.waitFor(() => expect(bobsStorage.readWorkout()).toBeUndefined());
	});

	test('a set of theirs that was removed before it was sent does not come back', async () => {
		bobsStorage.saveSession(session, { isConfirmed: false });
		bobsStorage.saveSet(setNumber(1));
		bobsStorage.removeSet(session, setNumber(1), at(40));
		const isReadAgain = new Promise<void>((done) => {
			const stop = onWorkoutStorageChange(() => {
				stop();
				done();
			});
		});
		// As another tab does when it has saved something.
		announceDeviceChange();
		await isReadAgain;

		expect(bobsStorage.countWaitingSets()).toBe(0);
	});
});
