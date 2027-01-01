// What the three routes that take history from devices do after a person has cleared their workouts.

import { beforeEach, describe, expect, test, vi } from 'vitest';
import { addAccount, everyRow, signedInDevice } from '#lib/server/auth/testing.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import type { Db } from '#lib/server/db/index.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { addSession, addSet, editSet } from '#lib/server/history/index.ts';
import { clearTrainingData } from '#lib/server/training-data/clear.ts';
import { POST as postSet } from '../sets/+server';
import { POST as postEdit } from '../sets/edits/+server';
import { POST as postSession } from './+server';

let db: Db;
let ann: User;
let ben: User;
vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

const CLEARED_AT = '2027-01-02T12:00:00.000Z';
const BEFORE = '2027-01-02T11:59:59.999Z';
const AFTER = '2027-01-02T12:00:00.001Z';

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date(CLEARED_AT) });
	db = createTestDb();
	ann = await addAccount(db, 'Ann');
	ben = await addAccount(db, 'Ben');
	clearTrainingData(db, signedInDevice(db, ann).cookies, 'onlyWorkouts');
	return () => vi.useRealTimers();
});

const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

const session = (startedAt: string) => ({
	id: uuid(1),
	date: '2027-01-02',
	startedAt,
	setupDay: 'push'
});
const set = (completedAt: string) => ({
	id: uuid(101),
	sessionId: uuid(1),
	exercise: 'barbell-squat',
	equipment: 'barbell',
	position: 1,
	weightKg: 60,
	fullReps: 5,
	partialReps: 0,
	restPauseReps: 0,
	isWarmup: false,
	reachedFailure: false,
	setupRevision: 1,
	completedAt
});
const edit = (editedAt: string) => ({
	id: uuid(201),
	editedAt,
	isRemoved: false,
	set: { ...set(BEFORE), fullReps: 9 }
});

async function send(handler: (event: never) => unknown, body: unknown, user = ann) {
	const request = new Request('http://localhost/', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
	const response = (await handler({ locals: { user }, request } as never)) as Response;
	return { status: response.status, reply: await response.json() };
}

const refusal = (field: string) => ({
	status: 400,
	reply: { message: expect.any(String), field, workoutsClearedAt: CLEARED_AT }
});

describe.each([
	['before', BEFORE],
	['at the same time as', CLEARED_AT]
])('something new from %s the clear is refused, and not stored', (_, time) => {
	test('a session', async () => {
		const before = everyRow(db);
		expect(await send(postSession, session(time))).toEqual(refusal('startedAt'));
		expect(everyRow(db)).toEqual(before);
	});

	test('a set, whether or not its session is stored', async () => {
		expect(await send(postSet, set(time))).toEqual(refusal('completedAt'));
		addSession(db, ann.id, session(AFTER));
		const before = everyRow(db);
		expect(await send(postSet, set(time))).toEqual(refusal('completedAt'));
		expect(everyRow(db)).toEqual(before);
	});

	test('a change, whether or not its set is stored', async () => {
		expect(await send(postEdit, edit(time))).toEqual(refusal('editedAt'));
		// As the Strong import does.
		addSession(db, ann.id, session(BEFORE));
		addSet(db, ann.id, set(BEFORE));
		const before = everyRow(db);
		expect(await send(postEdit, edit(time))).toEqual(refusal('editedAt'));
		expect(everyRow(db)).toEqual(before);
	});
});

test('what is already stored gets its usual 200', async () => {
	addSession(db, ann.id, session(BEFORE));
	addSet(db, ann.id, set(BEFORE));
	editSet(db, ann.id, edit(BEFORE));

	expect(await send(postSession, session(BEFORE))).toEqual({
		status: 200,
		reply: session(BEFORE)
	});
	expect(await send(postSet, set(BEFORE))).toMatchObject({ status: 200, reply: { fullReps: 9 } });
	expect(await send(postEdit, edit(BEFORE))).toMatchObject({
		status: 200,
		reply: { set: { fullReps: 9 }, isRemoved: false }
	});
});

test('a session from after the clear is stored, with its sets and changes', async () => {
	expect((await send(postSession, session(AFTER))).status).toBe(201);
	expect((await send(postSet, set(AFTER))).status).toBe(201);
	expect((await send(postEdit, edit(AFTER))).status).toBe(201);
});

test('a change since the clear to an old workout that was added again is stored', async () => {
	addSession(db, ann.id, session(BEFORE));
	addSet(db, ann.id, set(BEFORE));
	expect((await send(postEdit, edit(AFTER))).status).toBe(201);
});

test('a later set of a cleared workout gets the usual 409, so that its session is sent', async () => {
	expect((await send(postSet, set(AFTER))).status).toBe(409);
});

test("someone else's old workouts are still stored", async () => {
	expect((await send(postSession, session(BEFORE), ben)).status).toBe(201);
	expect((await send(postSet, set(BEFORE), ben)).status).toBe(201);
});
