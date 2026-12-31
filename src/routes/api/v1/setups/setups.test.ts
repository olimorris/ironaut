import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { RequestEvent, RequestHandler } from '@sveltejs/kit';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { handle } from '../../../../hooks.server.ts';
import { startSession } from '#lib/server/auth/sessions.ts';
import { addAccount, Device } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { approveProposal } from '#lib/server/setups/decide.ts';
import { defaultSetup, validateSetup } from '#lib/setup/index.ts';
import * as exportRoute from './active/export/+server.ts';
import * as currentRoute from './current/+server.ts';
import * as proposalsRoute from './proposals/+server.ts';
import * as proposalRoute from './proposals/[id]/+server.ts';
import * as replayRoute from './proposals/[id]/replay/+server.ts';
import * as revisionsRoute from './revisions/+server.ts';
import * as revisionRoute from './revisions/[revision]/+server.ts';

let db: Db;
let ann: Device;
let bob: Device;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(async () => {
	db = createTestDb();
	ann = await signedIn('Ann');
	bob = await signedIn('Bob');
});

async function signedIn(username: string) {
	const device = new Device();
	startSession(db, device.cookies, (await addAccount(db, username)).id);
	return device;
}

/** What a request to a route needs besides its path. */
interface Sent {
	params?: Record<string, string>;
	body?: unknown;
	contentType?: string;
}

/** Sends a request through the sign-in hook to a route. A string body is sent as it is. */
async function send(
	device: Device,
	// Each route has its own event type, so this takes any of them.
	route: (event: never) => ReturnType<RequestHandler>,
	{ params = {}, body, contentType = 'application/json' }: Sent = {}
) {
	const event = device.event('/api/v1/setups') as { request: Request; params: object };
	event.params = params;
	if (body !== undefined) {
		event.request = new Request('http://localhost/api/v1/setups', {
			method: 'POST',
			headers: { 'content-type': contentType },
			body: typeof body === 'string' ? body : JSON.stringify(body)
		});
	}
	const response = await handle({
		event: event as unknown as RequestEvent,
		resolve: (resolved) => route(resolved as never)
	} as Parameters<typeof handle>[0]);
	return { status: response.status, body: await response.json() };
}

const proposed = { ...defaultSetup, name: 'Changed' };
const propose = (device: Device, body: unknown = { setup: proposed, baseRevision: 1 }) =>
	send(device, proposalsRoute.POST, { body });

test('reads the setup, and proposes against it', async () => {
	const current = await send(ann, currentRoute.GET);
	expect(current).toEqual({
		status: 200,
		body: { revision: 1, setup: defaultSetup, createdAt: expect.any(String) }
	});

	const added = await propose(ann);
	expect(added).toEqual({
		status: 201,
		body: {
			id: 1,
			status: 'waiting',
			baseRevision: 1,
			createdAt: expect.any(String),
			decidedAt: null,
			isOutOfDate: false,
			setup: proposed,
			changes: ['Setup name: "Push, Pull, Legs" becomes "Changed"']
		}
	});

	const { body: proposal } = await send(ann, proposalRoute.GET, { params: { id: '1' } });
	expect(proposal).toEqual(added.body);
	expect((await send(ann, proposalsRoute.GET)).body.proposals).toMatchObject([
		{ id: 1, status: 'waiting', baseRevision: 1 }
	]);
	expect(await send(ann, currentRoute.GET)).toEqual(current);
});

test('lists revisions and reads an earlier one', async () => {
	await propose(ann);
	approveProposal(db, ann.cookies, 1);

	expect((await send(ann, revisionsRoute.GET)).body).toEqual({
		revisions: [
			{ revision: 2, createdAt: expect.any(String) },
			{ revision: 1, createdAt: expect.any(String) }
		]
	});
	const params = { revision: '1' };
	expect(await send(ann, revisionRoute.GET, { params })).toMatchObject({
		status: 200,
		body: { revision: 1, setup: defaultSetup }
	});
});

test('answers 409 with the current setup when the revision is out of date', async () => {
	await propose(ann);
	approveProposal(db, ann.cookies, 1);

	expect(await propose(ann)).toEqual({
		status: 409,
		body: {
			message: expect.any(String),
			current: { revision: 2, setup: proposed, createdAt: expect.any(String) }
		}
	});
	expect((await send(ann, proposalsRoute.GET)).body.proposals).toHaveLength(1);
});

test("answers 422 with the validator's errors when the setup is invalid", async () => {
	const setup = { ...defaultSetup, name: '', extra: true };
	const validation = validateSetup(setup, new Set());

	expect(await propose(ann, { setup, baseRevision: 1 })).toEqual({
		status: 422,
		body: { message: expect.any(String), errors: 'errors' in validation && validation.errors }
	});
	expect((await send(ann, proposalsRoute.GET)).body.proposals).toEqual([]);
});

test.each([
	['{', 'body'],
	[{ setup: proposed }, 'baseRevision'],
	[{ setup: proposed, baseRevision: 1.5 }, 'baseRevision'],
	[{ setup: proposed, baseRevision: 1, status: 'approved' }, 'status']
])('answers 400 to an unusable body, naming the field (%#)', async (body, field) => {
	expect(await propose(ann, body)).toEqual({
		status: 400,
		body: { field, message: expect.any(String) }
	});
});

test('answers 415 to a body that is not sent as JSON', async () => {
	const sent = { body: { setup: proposed, baseRevision: 1 }, contentType: 'text/plain' };

	expect((await send(ann, proposalsRoute.POST, sent)).status).toBe(415);
});

test("answers 404 to someone else's revision or proposal, and to ones that don't exist", async () => {
	await propose(ann);
	approveProposal(db, ann.cookies, 1);

	for (const revision of ['2', '99', '0', 'x']) {
		expect((await send(bob, revisionRoute.GET, { params: { revision } })).status).toBe(404);
	}
	for (const id of ['1', '99', '0', 'x']) {
		expect((await send(bob, proposalRoute.GET, { params: { id } })).status).toBe(404);
	}
});

test("replays the person's own proposal, and nobody else's", async () => {
	await propose(ann);
	const replay = (device: Device, id: string) => send(device, replayRoute.GET, { params: { id } });

	expect(await replay(ann, '1')).toEqual({
		status: 200,
		body: {
			outcome: 'noHistory',
			summary: expect.any(String),
			sessionCount: 0,
			differences: [],
			newExercises: [],
			notCompared: []
		}
	});
	for (const id of ['1', '99', '0', 'x']) {
		expect((await replay(bob, id)).status).toBe(404);
	}
	expect((await replay(new Device(), '1')).status).toBe(401);
});

const routes = {
	'active/export/+server.ts': exportRoute,
	'current/+server.ts': currentRoute,
	'proposals/+server.ts': proposalsRoute,
	'proposals/[id]/+server.ts': proposalRoute,
	'proposals/[id]/replay/+server.ts': replayRoute,
	'revisions/+server.ts': revisionsRoute,
	'revisions/[revision]/+server.ts': revisionRoute
};

describe('access', () => {
	const handlers = Object.entries(routes).flatMap(([file, route]) =>
		Object.entries(route).map(([method, handler]) => ({ name: `${method} ${file}`, handler }))
	);

	test.each(handlers)(
		'$name answers 401 when signed out, with or without the hook',
		async ({ handler }) => {
			expect((await send(new Device(), handler)).status).toBe(401);

			const reply = await handler({ locals: { user: null } } as never);
			expect(reply.status).toBe(401);
		}
	);

	test('the only routes read setups and make proposals', () => {
		const files = globSync('**/+server.ts', { cwd: import.meta.dirname });

		expect(files.sort()).toEqual(Object.keys(routes).sort());
		expect(handlers.map(({ name }) => name).sort()).toEqual([
			'GET active/export/+server.ts',
			'GET current/+server.ts',
			'GET proposals/+server.ts',
			'GET proposals/[id]/+server.ts',
			'GET proposals/[id]/replay/+server.ts',
			'GET revisions/+server.ts',
			'GET revisions/[revision]/+server.ts',
			'POST proposals/+server.ts'
		]);
	});
});

describe('the code that approves, rejects and restores', () => {
	const src = resolve(import.meta.dirname, '../../../..');
	const decideFile = join(src, 'lib/server/setups/decide.ts');

	/** The project's own files that a file imports. */
	function importsOf(file: string): string[] {
		const specifiers = readFileSync(file, 'utf8').matchAll(
			/(?:from|import)\s*\(?\s*['"]((?:\.|#lib\/)[^'"]*)['"]/g
		);
		return [...specifiers].flatMap(([, specifier]) => {
			const path = specifier.startsWith('#lib/')
				? join(src, 'lib', specifier.slice('#lib/'.length))
				: resolve(dirname(file), specifier);
			return [path, `${path}.ts`].filter(
				(candidate) => /\.\w+$/.test(candidate) && existsSync(candidate)
			);
		});
	}

	/** Every file that these ones import, directly or through another file. */
	function reachableFrom(files: string[]): Set<string> {
		const reached = new Set(files);
		// A set also visits what's added to it during the loop.
		for (const file of reached) {
			importsOf(file).forEach((imported) => reached.add(imported));
		}
		return reached;
	}

	test('is never imported by the API or by agents’ connections', () => {
		const outsideCode = globSync('routes/{api,mcp}/**/*.ts', { cwd: src })
			.filter((file) => !file.endsWith('.test.ts'))
			.map((file) => join(src, file));

		const reached = reachableFrom(outsideCode);

		// Shows that the search follows imports, so it would find the file if it were there.
		expect(reached).toContain(join(src, 'lib/server/setups/describe-changes.ts'));
		expect(reachableFrom([import.meta.filename])).toContain(decideFile);
		expect(reached).not.toContain(decideFile);
	});
});
