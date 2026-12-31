import type { RequestEvent } from '@sveltejs/kit';
import { beforeEach, expect, test, vi } from 'vitest';
import { addAccount } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { PATCH } from './[id]/+server.ts';
import { GET, POST } from './+server.ts';

let db: Db;
let userId: number;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(async () => {
	db = createTestDb();
	userId = (await addAccount(db)).id;
});

/** Calls a route as the signed-in person. A string body is sent as it is. */
async function send(
	route: (event: never) => Response | Promise<Response>,
	path: string,
	{ body, id }: { body?: unknown; id?: string } = {}
) {
	const url = new URL(path, 'http://localhost');
	const text = typeof body === 'string' ? body : JSON.stringify(body);
	const request = new Request(url, body === undefined ? {} : { method: 'POST', body: text });
	const event = { url, request, params: { id }, locals: { user: { id: userId } } };
	const response = await route(event as unknown as RequestEvent as never);
	return { status: response.status, body: await response.json() };
}

const exercise = {
	requestId: 'request-1',
	name: 'Zercher Carry',
	equipment: 'barbell',
	mainMuscles: ['abs']
};

test('adds, searches, renames and hides an exercise', async () => {
	const path = '/api/v1/exercises';
	const added = await send(POST, path, { body: exercise });
	const repeated = await send(POST, path, { body: exercise });
	const { id } = added.body.exercise;

	expect(added.status).toBe(201);
	expect(repeated).toEqual({ status: 200, body: added.body });
	expect((await send(GET, `${path}?q=zercher`)).body.exercises).toEqual([added.body.exercise]);

	const changes = { name: 'Zercher Walk', isHidden: true };
	const changed = await send(PATCH, `${path}/${id}`, { id, body: changes });

	expect(changed).toMatchObject({ status: 200, body: { exercise: { id, ...changes } } });
	expect((await send(GET, `${path}?q=zercher`)).body.exercises).toEqual([]);
});

test('answers 400, naming the field', async () => {
	const body = { ...exercise, equipment: 'rope' };

	expect(await send(POST, '/api/v1/exercises', { body })).toMatchObject({
		status: 400,
		body: { errors: [{ path: 'equipment' }] }
	});
	expect(await send(GET, '/api/v1/exercises?query=row')).toMatchObject({
		status: 400,
		body: { errors: [{ path: 'query' }] }
	});
	expect(await send(POST, '/api/v1/exercises', { body: '{' })).toMatchObject({ status: 400 });
});

test('answers 404 for an exercise the person doesn’t have', async () => {
	const result = await send(PATCH, '/api/v1/exercises/custom-none', {
		id: 'custom-none',
		body: { isHidden: true }
	});

	expect(result.status).toBe(404);
});
