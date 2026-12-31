import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import {
	toPastSessions,
	type SessionWithSets,
	type WorkoutSession,
	type WorkoutSet
} from '#lib/history/index.ts';
import type { Db } from '#lib/server/db/index.ts';
import { users, workoutSetVersions } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import type { SetVersion } from '#lib/server/history/index.ts';
import type { SetEdit } from '#lib/server/history/set-edit.ts';
import { GET as getHistory, POST as postSession } from '../../sessions/+server';
import { POST as postSet } from '../+server';
import { GET as getVersions, POST as postEdit } from './+server';

let db: Db;
vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-02T12:00:00.000Z') });
	db = createTestDb();
	for (const username of ['ann', 'ben']) {
		db.insert(users)
			.values({ username, usernameKey: username, role: 'member', passwordHash: 'made-up' })
			.run();
	}
	return () => vi.useRealTimers();
});

const ann = 1;
const ben = 2;

const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

const session: WorkoutSession = {
	id: uuid(1),
	date: '2027-01-01',
	startedAt: '2027-01-01T18:00:00.000Z',
	setupDay: 'push'
};

const set: WorkoutSet = {
	id: uuid(101),
	sessionId: session.id,
	exercise: 'bench-press',
	equipment: 'an-equipment-id',
	position: 1,
	weightKg: 60,
	fullReps: 8,
	partialReps: 0,
	restPauseReps: 0,
	isWarmup: false,
	reachedFailure: true,
	setupRevision: 4,
	completedAt: '2027-01-01T18:05:00.000Z'
};

/** An edit to `fullReps`, which is how these tests tell versions apart. */
const correction = (number: number, editedAt: string, fullReps: number): SetEdit => ({
	id: uuid(number),
	editedAt,
	isRemoved: false,
	set: { ...set, fullReps }
});

const early = correction(201, '2027-01-02T09:00:00.000Z', 9);
const late = correction(202, '2027-01-02T10:00:00.000Z', 10);
const removal: SetEdit = { ...early, id: uuid(203), isRemoved: true, set };

/** Calls a route as a person, or signed out with null. */
async function send(
	// Each route has its own event type, so this takes any of them.
	handler: (event: never) => unknown,
	userId: number | null,
	{ body, query = '' }: { body?: unknown; query?: string } = {}
) {
	const url = new URL(`http://localhost/api/v1/sets/edits?${query}`);
	const request = new Request(url, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
	const locals = { user: userId === null ? null : { id: userId } };
	const response = (await handler({ locals, request, url } as never)) as Response;
	return { status: response.status, reply: await response.json() };
}

const sendSet = (userId: number, body: unknown) => send(postSet, userId, { body });
const sendEdit = (userId: number, body: unknown) => send(postEdit, userId, { body });

async function readSessions(userId: number, query = 'from=2000-01-01&to=2099-12-31') {
	const { reply } = await send(getHistory, userId, { query });
	return reply.sessions as SessionWithSets[];
}

const readSets = async (userId: number) => (await readSessions(userId)).flatMap(({ sets }) => sets);

async function readVersions(userId: number) {
	const { status, reply } = await send(getVersions, userId, { query: `set=${set.id}` });
	expect(status).toBe(200);
	return reply.versions as SetVersion[];
}

const loggedReps = async (userId: number) =>
	(await readVersions(userId)).map((version) => version.set.fullReps);

beforeEach(async () => {
	await send(postSession, ann, { body: session });
});

describe('with a stored set', () => {
	beforeEach(async () => {
		await sendSet(ann, set);
	});

	test('an edit can change every value, and the first send is logged', async () => {
		const other = { ...session, id: uuid(2) };
		await send(postSession, ann, { body: other });
		const changed: WorkoutSet = {
			id: set.id,
			sessionId: other.id,
			exercise: 'squat',
			equipment: 'another-equipment-id',
			position: 2,
			weightKg: 61.23496995,
			fullReps: 5,
			partialReps: 1,
			restPauseReps: 2,
			isWarmup: true,
			reachedFailure: false,
			setupRevision: 5,
			completedAt: '2027-01-01T18:06:00.123Z'
		};

		expect(await sendEdit(ann, { ...early, set: changed })).toEqual({
			status: 201,
			reply: { set: changed, isRemoved: false }
		});

		expect(await readSets(ann)).toEqual([changed]);
		expect(await readVersions(ann)).toEqual([
			{ set: changed, isRemoved: false, editedAt: early.editedAt },
			{ set, isRemoved: false, editedAt: null }
		]);
	});

	test.each([
		['in order', [early, late]],
		['the later one first', [late, early]]
	])('the latest of two edits wins, arriving %s', async (_, edits) => {
		for (const edit of edits) expect((await sendEdit(ann, edit)).status).toBe(201);

		expect(await readSets(ann)).toEqual([late.set]);
		expect(await loggedReps(ann)).toEqual([10, 9, 8]);
	});

	test('the reply to an edit that lost holds the version that won', async () => {
		await sendEdit(ann, late);

		expect(await sendEdit(ann, early)).toEqual({
			status: 201,
			reply: { set: late.set, isRemoved: false }
		});
	});

	test('edits made at the same time end the same way in either order', async () => {
		const tied = { ...late, editedAt: early.editedAt };
		await send(postSession, ben, { body: session });
		await sendSet(ben, set);

		for (const edit of [early, tied]) await sendEdit(ann, edit);
		for (const edit of [tied, early]) await sendEdit(ben, edit);

		expect(await readVersions(ann)).toEqual(await readVersions(ben));
		expect(await readSets(ann)).toEqual(await readSets(ben));
	});

	test('an edit from before the set was completed still counts', async () => {
		await sendEdit(ann, { ...early, editedAt: '2020-01-01T00:00:00.000Z' });

		expect(await readSets(ann)).toEqual([early.set]);
	});

	describe("from a device whose clock is ahead of the server's", () => {
		const fromTheFuture = correction(204, '2099-01-01T00:00:00.000Z', 20);

		test('an edit counts from when it arrived, so a later one beats it', async () => {
			await sendEdit(ann, late);
			await sendEdit(ann, fromTheFuture);
			expect(await readSets(ann)).toEqual([fromTheFuture.set]);
			expect((await readVersions(ann))[0].editedAt).toBe('2027-01-02T12:00:00.000Z');

			vi.setSystemTime('2027-01-02T12:01:00.000Z');
			const afterwards = correction(205, '2027-01-02T12:00:30.000Z', 21);
			await sendEdit(ann, afterwards);

			expect(await readSets(ann)).toEqual([afterwards.set]);
		});

		test('sending the edit again later leaves it counting from the first time', async () => {
			await sendEdit(ann, fromTheFuture);
			vi.setSystemTime('2027-01-02T12:01:00.000Z');
			const afterwards = correction(205, '2027-01-02T12:00:30.000Z', 21);
			await sendEdit(ann, afterwards);

			vi.setSystemTime('2027-01-02T13:00:00.000Z');
			expect(await sendEdit(ann, fromTheFuture)).toEqual({
				status: 200,
				reply: { set: afterwards.set, isRemoved: false }
			});
		});

		test('two edits that arrive in the same millisecond keep their order', async () => {
			// Its ID sorts first, so only the device's time can put it last.
			const next = correction(200, '2099-01-01T00:01:00.000Z', 21);
			await sendEdit(ann, fromTheFuture);
			await sendEdit(ann, next);

			expect(await readSets(ann)).toEqual([next.set]);
		});
	});

	test('a removed set leaves history and targets, and stays in the log', async () => {
		expect(await sendEdit(ann, removal)).toEqual({
			status: 201,
			reply: { set, isRemoved: true }
		});

		const sessions = await readSessions(ann);
		expect(sessions).toEqual([{ ...session, sets: [] }]);
		expect(toPastSessions(sessions)).toEqual([{ sets: [] }]);
		expect(await readSessions(ann, 'exercise=bench-press')).toEqual([]);
		expect(await readVersions(ann)).toEqual([
			{ set, isRemoved: true, editedAt: removal.editedAt },
			{ set, isRemoved: false, editedAt: null }
		]);
	});

	test('a later edit puts a removed set back, and an earlier one does not', async () => {
		await sendEdit(ann, removal);
		await sendEdit(ann, correction(206, '2027-01-02T08:00:00.000Z', 7));
		expect(await readSets(ann)).toEqual([]);

		await sendEdit(ann, late);

		expect(await readSets(ann)).toEqual([late.set]);
		expect((await readVersions(ann)).map(({ isRemoved }) => isRemoved)).toEqual([
			false,
			true,
			false,
			false
		]);
	});

	test('sending an edit again changes nothing, even if it differs', async () => {
		await sendEdit(ann, early);
		await sendEdit(ann, late);
		const before = db.select().from(workoutSetVersions).all();
		vi.setSystemTime('2027-01-02T13:00:00.000Z');

		const latest = { status: 200, reply: { set: late.set, isRemoved: false } };
		expect(await sendEdit(ann, early)).toEqual(latest);
		expect(await sendEdit(ann, late)).toEqual(latest);
		expect(await sendEdit(ann, { ...early, editedAt: '2027-01-02T12:30:00.000Z' })).toEqual(latest);

		expect(db.select().from(workoutSetVersions).all()).toEqual(before);
		expect(await readSets(ann)).toEqual([late.set]);
	});

	test('sending the set again undoes neither an edit nor a removal', async () => {
		await sendEdit(ann, early);
		expect(await sendSet(ann, set)).toEqual({ status: 200, reply: early.set });
		expect(await readSets(ann)).toEqual([early.set]);

		await sendEdit(ann, { ...late, isRemoved: true });
		expect(await sendSet(ann, set)).toEqual({
			status: 200,
			reply: { ...late.set, isRemoved: true }
		});
		expect(await readSets(ann)).toEqual([]);
		expect(await loggedReps(ann)).toEqual([10, 9, 8]);
	});

	test('a set that was never edited has one version', async () => {
		expect(await readVersions(ann)).toEqual([{ set, isRemoved: false, editedAt: null }]);
	});

	test("an edit that moves the set to a session that isn't stored gets a 409", async () => {
		const moved = { ...early, set: { ...early.set, sessionId: uuid(99) } };

		expect((await sendEdit(ann, moved)).status).toBe(409);
		expect(await readVersions(ann)).toEqual([{ set, isRemoved: false, editedAt: null }]);
	});

	test("someone else can't edit the set or read its log", async () => {
		expect((await sendEdit(ben, early)).status).toBe(409);
		expect(await send(getVersions, ben, { query: `set=${set.id}` })).toEqual({
			status: 404,
			reply: { message: 'No such set' }
		});

		// With a session of the same ID, the edit makes a set of ben's own.
		await send(postSession, ben, { body: session });
		await sendEdit(ben, removal);

		expect(await readSets(ann)).toEqual([set]);
		expect(await readVersions(ann)).toEqual([{ set, isRemoved: false, editedAt: null }]);
	});

	test("deleting an account deletes its log and leaves everyone else's", async () => {
		await send(postSession, ben, { body: session });
		await sendSet(ben, set);
		await sendEdit(ann, early);
		await sendEdit(ben, early);

		db.delete(users).where(eq(users.id, ann)).run();

		const owners = db.select({ userId: workoutSetVersions.userId }).from(workoutSetVersions).all();
		expect(owners).toEqual([{ userId: ben }, { userId: ben }]);
	});

	test.each([
		['id', { id: 'not-a-uuid' }],
		['id', { id: set.id }],
		['editedAt', { editedAt: '2027-01-02' }],
		['editedAt', { editedAt: undefined }],
		['isRemoved', { isRemoved: undefined }],
		['set', { set: undefined }],
		['set', { set: 'a set' }],
		['set.fullReps', { set: { ...set, fullReps: -1 } }],
		['set.surprise', { set: { ...set, surprise: 1 } }],
		['surprise', { surprise: 1 }]
	])('an edit with a problem in %s gets a 400: %j', async (field, change) => {
		expect(await sendEdit(ann, { ...early, ...change })).toEqual({
			status: 400,
			reply: { field, message: expect.stringContaining(field.replace('set.', '')) }
		});
		expect(await readVersions(ann)).toHaveLength(1);
	});

	test('a body that is not an object gets a 400', async () => {
		expect(await sendEdit(ann, null)).toMatchObject({ status: 400, reply: { field: 'body' } });
	});
});

describe('an edit that arrives before the set', () => {
	test('is stored, and the late first send only goes in the log, once', async () => {
		expect(await sendEdit(ann, early)).toEqual({
			status: 201,
			reply: { set: early.set, isRemoved: false }
		});
		expect(await loggedReps(ann)).toEqual([9]);

		for (let sends = 0; sends < 2; sends++) {
			expect(await sendSet(ann, set)).toEqual({ status: 200, reply: early.set });
		}

		expect(await readSets(ann)).toEqual([early.set]);
		expect(await loggedReps(ann)).toEqual([9, 8]);
	});

	test('keeps the set removed if it was a removal', async () => {
		await sendEdit(ann, removal);

		expect((await sendSet(ann, set)).reply).toEqual({ ...set, isRemoved: true });
		expect(await readSets(ann)).toEqual([]);
	});

	test('gets a 409 if the session is missing too', async () => {
		expect((await sendEdit(ben, early)).status).toBe(409);
		expect(db.select().from(workoutSetVersions).all()).toEqual([]);
	});
});

test('reading a log without saying which set gets a 400', async () => {
	expect(await send(getVersions, ann)).toMatchObject({ status: 400, reply: { field: 'set' } });
});

test.each([
	['reading a log', getVersions],
	['sending an edit', postEdit]
])('%s needs sign-in', async (_, handler) => {
	expect((await send(handler, null, { body: early })).status).toBe(401);
});
