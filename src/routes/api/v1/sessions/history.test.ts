// Covers `/api/v1/sessions` and `/api/v1/sets` together, because a set needs its session.

import { eq } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/sqlite-core';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { SessionWithSets, WorkoutSession, WorkoutSet } from '#lib/history/index.ts';
import type { Db } from '#lib/server/db/index.ts';
import { users, workoutSessions, workoutSets } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { LOGGED_BY_HEADER } from '#lib/offline/format.ts';
import { POST as postSet } from '../sets/+server';
import { POST as postEdit } from '../sets/edits/+server';
import { GET, POST as postSession } from './+server';

let db: Db;
vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(() => {
	db = createTestDb();
	for (const username of ['ann', 'ben']) {
		db.insert(users)
			.values({ username, usernameKey: username, role: 'member', passwordHash: 'made-up' })
			.run();
	}
});

const ann = 1;
const ben = 2;

const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

const session: WorkoutSession = {
	id: uuid(1),
	date: '2026-12-31',
	// Already the next day in UTC.
	startedAt: '2027-01-01T02:00:00.123Z',
	setupDay: 'push'
};

const set: WorkoutSet = {
	id: uuid(101),
	sessionId: session.id,
	exercise: 'bench-press',
	equipment: 'an-equipment-id',
	position: 2,
	// 135 lb, which isn't a round number of kg.
	weightKg: 61.23496995,
	fullReps: 8,
	partialReps: 2,
	restPauseReps: 3,
	isWarmup: false,
	reachedFailure: true,
	setupRevision: 4,
	completedAt: '2027-01-01T02:05:00.456Z'
};

/** Calls a route as a person, or signed out with null. */
async function send(
	// Each route has its own event type, so this takes any of them.
	handler: (event: never) => unknown,
	userId: number | null,
	{ body, query = '' }: { body?: unknown; query?: string } = {}
) {
	const url = new URL(`http://localhost/api/v1/sessions?${query}`);
	const request = new Request(url, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
	const locals = { user: userId === null ? null : { id: userId } };
	const response = (await handler({ locals, request, url } as never)) as Response;
	return { status: response.status, reply: await response.json() };
}

const sendSession = (userId: number, body: unknown) => send(postSession, userId, { body });
const sendSet = (userId: number, body: unknown) => send(postSet, userId, { body });

async function read(userId: number, query = 'from=2000-01-01&to=2099-12-31') {
	const { status, reply } = await send(GET, userId, { query });
	expect(status).toBe(200);
	return reply.sessions as SessionWithSets[];
}

test('a session and its sets read back exactly as they were sent', async () => {
	const warmup = {
		...set,
		id: uuid(102),
		weightKg: 0,
		fullReps: 0,
		isWarmup: true,
		reachedFailure: false,
		completedAt: '2027-01-01T02:06:00.000Z'
	};

	expect(await sendSession(ann, session)).toEqual({ status: 201, reply: session });
	expect(await read(ann)).toEqual([{ ...session, sets: [] }]);
	expect(await sendSet(ann, set)).toEqual({ status: 201, reply: set });
	expect(await sendSet(ann, warmup)).toEqual({ status: 201, reply: warmup });

	expect(await read(ann)).toEqual([{ ...session, sets: [set, warmup] }]);
});

test('a repeat succeeds and keeps the first one, even if it differs', async () => {
	await sendSession(ann, session);
	await sendSet(ann, set);

	expect(await sendSession(ann, session)).toEqual({ status: 200, reply: session });
	expect(await sendSession(ann, { ...session, setupDay: 'pull' })).toEqual({
		status: 200,
		reply: session
	});
	expect(await sendSet(ann, set)).toEqual({ status: 200, reply: set });
	expect(await sendSet(ann, { ...set, fullReps: 1, sessionId: uuid(99) })).toEqual({
		status: 200,
		reply: set
	});

	expect(await read(ann)).toEqual([{ ...session, sets: [set] }]);
});

test("a set without its session gets a 409, and is stored once the session's there", async () => {
	expect(await sendSet(ann, set)).toEqual({
		status: 409,
		reply: { message: expect.any(String) }
	});
	expect(db.select().from(workoutSets).all()).toEqual([]);

	await sendSession(ann, session);
	expect((await sendSet(ann, set)).status).toBe(201);
});

describe('invalid input gets a 400 that names the field, and nothing is saved', () => {
	const missing = undefined;

	test.each([
		['id', 'not-a-uuid'],
		['id', 'ABCDEF00-0000-4000-8000-000000000001'],
		['date', '2026-02-30'],
		['date', missing],
		['startedAt', '2026-12-31T18:30:00+02:00'],
		['setupDay', ''],
		['surprise', 1]
	])('session with %s: %j', async (field, value) => {
		expect(await sendSession(ann, { ...session, [field]: value })).toEqual({
			status: 400,
			reply: { field, message: expect.stringContaining(field) }
		});
		expect(await read(ann)).toEqual([]);
	});

	test.each([
		['id', 7],
		['sessionId', missing],
		['exercise', ''],
		['equipment', missing],
		['position', 0],
		['weightKg', -1],
		['weightKg', '60'],
		['fullReps', 1.5],
		['partialReps', -1],
		['restPauseReps', missing],
		['isWarmup', 'no'],
		['reachedFailure', missing],
		['setupRevision', 0],
		['completedAt', 'yesterday'],
		['surprise', 1]
	])('set with %s: %j', async (field, value) => {
		await sendSession(ann, session);

		expect(await sendSet(ann, { ...set, [field]: value })).toEqual({
			status: 400,
			reply: { field, message: expect.stringContaining(field) }
		});
		expect(await read(ann)).toEqual([{ ...session, sets: [] }]);
	});

	test('a body that is not an object', async () => {
		for (const handler of [postSession, postSet]) {
			expect(await send(handler, ann, { body: null })).toMatchObject({
				status: 400,
				reply: { field: 'body' }
			});
		}
	});

	test('a history request without a filter', async () => {
		expect(await send(GET, ann)).toMatchObject({ status: 400, reply: { field: 'from' } });
	});
});

describe('reading', () => {
	const sessionOn = (number: number, date: string) => ({
		...session,
		id: uuid(number),
		date,
		startedAt: `${date}T18:00:00.000Z`
	});

	test('a date range includes both dates, oldest first', async () => {
		for (const [number, day] of [
			[4, '13'],
			[3, '12'],
			[1, '10'],
			[2, '11']
		] as const) {
			await sendSession(ann, sessionOn(number, `2026-12-${day}`));
		}

		const found = await read(ann, 'from=2026-12-11&to=2026-12-12');

		expect(found.map(({ id }) => id)).toEqual([uuid(2), uuid(3)]);
	});

	test('a date range goes by the date where the person was', async () => {
		await sendSession(ann, session);

		expect(await read(ann, 'from=2026-12-31&to=2026-12-31')).toHaveLength(1);
		expect(await read(ann, 'from=2027-01-01&to=2027-01-01')).toEqual([]);
	});

	test("an exercise gives each session that has it, with only that exercise's sets", async () => {
		const [first, second, without] = [
			sessionOn(1, '2026-12-10'),
			sessionOn(2, '2026-12-11'),
			sessionOn(3, '2026-12-12')
		];
		for (const each of [first, second, without]) await sendSession(ann, each);
		const inFirst = { ...set, sessionId: first.id };
		const inSecond = { ...set, id: uuid(102), sessionId: second.id };
		await sendSet(ann, inFirst);
		await sendSet(ann, inSecond);
		await sendSet(ann, { ...inFirst, id: uuid(103), exercise: 'squat' });
		await sendSet(ann, { ...set, id: uuid(104), sessionId: without.id, exercise: 'squat' });

		expect(await read(ann, 'exercise=bench-press')).toEqual([
			{ ...first, sets: [inFirst] },
			{ ...second, sets: [inSecond] }
		]);
		expect(await read(ann, 'exercise=never-done')).toEqual([]);
	});

	test('sets come back in the order they were done, not the order they arrived', async () => {
		await sendSession(ann, session);
		for (const minute of [3, 1, 2]) {
			const completedAt = `2027-01-01T02:0${minute}:00.000Z`;
			await sendSet(ann, { ...set, id: uuid(100 + minute), completedAt });
		}

		for (const query of [undefined, 'exercise=bench-press']) {
			const [{ sets }] = await read(ann, query);
			expect(sets.map(({ id }) => id)).toEqual([uuid(101), uuid(102), uuid(103)]);
		}
	});
});

describe("other people's history", () => {
	beforeEach(async () => {
		await sendSession(ann, session);
		await sendSet(ann, set);
	});

	test("can't be read or added to", async () => {
		expect(await read(ben)).toEqual([]);
		expect(await read(ben, 'exercise=bench-press')).toEqual([]);
		expect((await sendSet(ben, { ...set, id: uuid(102) })).status).toBe(409);
		expect((await sendSet(ben, set)).status).toBe(409);
		expect(await read(ann)).toEqual([{ ...session, sets: [set] }]);
	});

	test('an ID that someone else has used is saved separately', async () => {
		const bensSession = { ...session, setupDay: 'legs' };
		const bensSet = { ...set, fullReps: 5 };

		expect(await sendSession(ben, bensSession)).toEqual({ status: 201, reply: bensSession });
		expect(await sendSet(ben, bensSet)).toEqual({ status: 201, reply: bensSet });

		expect(await read(ben)).toEqual([{ ...bensSession, sets: [bensSet] }]);
		expect(await read(ann)).toEqual([{ ...session, sets: [set] }]);
	});

	test("deleting an account deletes its history and leaves everyone else's", async () => {
		await sendSession(ben, session);
		await sendSet(ben, set);

		db.delete(users).where(eq(users.id, ann)).run();

		const owners = [workoutSessions, workoutSets].flatMap((table) =>
			db.select({ userId: table.userId }).from(table).all()
		);
		expect(owners).toEqual([{ userId: ben }, { userId: ben }]);
	});
});

test('history links only to its person and its own sessions', () => {
	const linkedTables = [workoutSessions, workoutSets].flatMap((table) =>
		getTableConfig(table).foreignKeys.map(
			(key) => getTableConfig(key.reference().foreignTable).name
		)
	);

	expect(new Set(linkedTables)).toEqual(new Set(['users', 'workout_sessions']));
});

test.each([
	['reading history', GET],
	['sending a session', postSession],
	['sending a set', postSet]
])('%s needs sign-in', async (_, handler) => {
	expect(await send(handler, null, { body: session })).toEqual({
		status: 401,
		reply: { message: 'Sign in first' }
	});
});

describe('a request that names the account that logged it', () => {
	const sendLoggedBy = async (
		handler: (event: never) => unknown,
		loggedBy: string,
		body: unknown
	) => {
		const request = new Request('http://localhost/', {
			method: 'POST',
			headers: { 'content-type': 'application/json', [LOGGED_BY_HEADER]: loggedBy },
			body: JSON.stringify(body)
		});
		const reply = (await handler({ locals: { user: { id: ann } }, request } as never)) as Response;
		return reply.status;
	};
	const edit = { id: uuid(500), editedAt: set.completedAt, isRemoved: true, set };

	test('is stored if that account is signed in', async () => {
		expect(await sendLoggedBy(postSession, String(ann), session)).toBe(201);
		expect(await sendLoggedBy(postSet, String(ann), set)).toBe(201);
		expect(await sendLoggedBy(postEdit, String(ann), edit)).toBe(201);
	});

	test.each([String(ben), '', 'ann'])(
		'changes nothing if it names %j instead',
		async (loggedBy) => {
			expect(await sendLoggedBy(postSession, loggedBy, session)).toBe(403);
			expect(await read(ann)).toEqual([]);

			await sendSession(ann, session);
			await sendSet(ann, set);
			const another = { ...set, id: uuid(102) };
			expect(await sendLoggedBy(postSet, loggedBy, another)).toBe(403);
			expect(await sendLoggedBy(postEdit, loggedBy, edit)).toBe(403);
			expect(await read(ann)).toEqual([{ ...session, sets: [set] }]);
			expect(await read(ben)).toEqual([]);
		}
	);
});
