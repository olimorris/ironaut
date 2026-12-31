import { isHttpError } from '@sveltejs/kit';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Equipment } from '#lib/equipment/index.ts';
import type { Db } from '#lib/server/db/index.ts';
import { users } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { GET, POST } from './+server';
import { DELETE, PATCH } from './[id]/+server';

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

interface Sent {
	body?: unknown;
	contentType?: string;
	id?: string;
}

/** Calls a route as a person, or signed out with null. */
async function send(
	// Each route has its own event type, so this takes any of them.
	handler: (event: never) => unknown,
	userId: number | null,
	{ body, contentType = 'application/json', id }: Sent = {}
) {
	const request = new Request('http://localhost/api/v1/equipment', {
		method: 'POST',
		headers: { 'content-type': contentType },
		body: typeof body === 'string' ? body : JSON.stringify(body)
	});
	const locals = { user: userId === null ? null : { id: userId } };
	try {
		const response = (await handler({ locals, request, params: { id } } as never)) as Response;
		const reply = response.status === 204 ? null : await response.json();
		return { status: response.status, reply };
	} catch (thrown) {
		if (!isHttpError(thrown)) throw thrown;
		return { status: thrown.status, reply: thrown.body };
	}
}

const list = async (userId: number) => (await send(GET, userId)).reply.equipment as Equipment[];
const bar = { name: 'Short bar', type: 'barbell', weights: { listKg: [10, 20] } };

test('adds, lists, changes and removes', async () => {
	const added = await send(POST, ann, { body: bar });
	expect(added).toEqual({ status: 201, reply: { id: expect.any(String), ...bar } });
	const { id } = added.reply;
	expect(await list(ann)).toContainEqual(added.reply);

	const weights = { lowestKg: 10, highestKg: 40, stepKg: 5 };
	expect(await send(PATCH, ann, { id, body: { weights } })).toEqual({
		status: 200,
		reply: { ...added.reply, weights }
	});

	expect((await send(DELETE, ann, { id })).status).toBe(204);
	expect((await list(ann)).map((piece) => piece.id)).not.toContain(id);
});

test('bad input gets a 400 that names the field', async () => {
	const [{ id }] = await list(ann);
	const body = { weights: { lowestKg: 1, highestKg: 2, stepKg: 0 } };

	for (const reply of [
		await send(POST, ann, { body: { ...bar, ...body } }),
		await send(PATCH, ann, { id, body })
	]) {
		expect(reply).toEqual({
			status: 400,
			reply: { field: 'weights.stepKg', message: expect.any(String) }
		});
	}
	expect(await send(POST, ann, { body: '{' })).toMatchObject({
		status: 400,
		reply: { field: 'body' }
	});
});

test('a body that is not sent as JSON is refused', async () => {
	const reply = await send(POST, ann, { body: bar, contentType: 'text/plain' });

	expect(reply.status).toBe(415);
});

test("another person's equipment is not found", async () => {
	const [{ id }] = await list(ann);

	expect((await send(PATCH, ben, { id, body: { name: 'Mine' } })).status).toBe(404);
	expect((await send(DELETE, ben, { id })).status).toBe(404);
});

test.each([
	['GET', GET],
	['POST', POST],
	['PATCH', PATCH],
	['DELETE', DELETE]
])('%s needs sign-in', async (_, handler) => {
	expect((await send(handler, null, { body: bar, id: 'x' })).status).toBe(401);
});
