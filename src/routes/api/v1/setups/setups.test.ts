import { randomUUID } from 'node:crypto';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { RequestEvent, RequestHandler } from '@sveltejs/kit';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { handle } from '../../../../hooks.server.ts';
import { startSession } from '#lib/server/auth/sessions.ts';
import { addAccount, Device } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { addEquipment } from '#lib/server/equipment/index.ts';
import { addSession, addSet } from '#lib/server/history/index.ts';
import { approveProposal } from '#lib/server/setups/decide.ts';
import { setWeightUnit } from '#lib/server/weight/unit.ts';
import { defaultSetup, validateSetup } from '#lib/setup/index.ts';
import * as exportRoute from './active/export/+server.ts';
import * as currentRoute from './current/+server.ts';
import * as importRoute from './import/+server.ts';
import * as proposalsRoute from './proposals/+server.ts';
import * as proposalRoute from './proposals/[id]/+server.ts';
import * as replayRoute from './proposals/[id]/replay/+server.ts';
import * as revisionsRoute from './revisions/+server.ts';
import * as revisionRoute from './revisions/[revision]/+server.ts';

let db: Db;
let ann: Device;
let bob: Device;
let annId: number;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(async () => {
	db = createTestDb();
	ann = new Device();
	annId = (await addAccount(db, 'Ann')).id;
	startSession(db, ann.cookies, annId);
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
			// A browser always says which site a request like this was sent from.
			headers: { 'content-type': contentType, origin: 'http://localhost' },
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
			changes: ['Setup name: "Push, Pull, Legs" becomes "Changed"'],
			exercisesToAdd: []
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

/** Stores two push sessions of Ann's, the first with every set at the bottom of the rep range. */
function trainTwice() {
	const equipment = addEquipment(db, annId, {
		name: 'Gym bar',
		type: 'barbell',
		weights: { listKg: [32, 34] }
	}).id;
	for (const date of ['2026-12-01', '2026-12-03']) {
		const sessionId = randomUUID();
		const startedAt = `${date}T10:00:00.000Z`;
		addSession(db, annId, { id: sessionId, date, startedAt, setupDay: 'push' });
		for (let set = 0; set < 3; set++) {
			addSet(db, annId, {
				id: randomUUID(),
				sessionId,
				exercise: 'barbell-bench-press',
				equipment,
				position: 1,
				weightKg: 32,
				fullReps: 8,
				partialReps: 0,
				restPauseReps: 0,
				isWarmup: false,
				reachedFailure: false,
				setupRevision: 1,
				completedAt: startedAt
			});
		}
	}
}

test.each([
	['kg', 'set 34 kg for 6 reps instead of 32 kg for 9 reps'],
	['lb', 'set 74.96 lb for 6 reps instead of 70.55 lb for 9 reps']
] as const)('replays in %s for someone who chose it', async (unit, weights) => {
	setWeightUnit(db, annId, unit);
	trainTwice();
	const setup = structuredClone(defaultSetup);
	// Moves up as soon as every set reaches the bottom of the rep range.
	setup.progression.double[1].when = { allSetsAtLeast: 'range.min' };
	await propose(ann, { setup, baseRevision: 1 });

	const { body } = await send(ann, replayRoute.GET, { params: { id: '1' } });

	expect(body.differences).toEqual([
		expect.objectContaining({ sentence: expect.stringContaining(weights) })
	]);
});

const routes = {
	'active/export/+server.ts': exportRoute,
	'current/+server.ts': currentRoute,
	'import/+server.ts': importRoute,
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
			'POST import/+server.ts',
			'POST proposals/+server.ts'
		]);
	});
});

describe('the code that changes the setup in effect or deletes training data', () => {
	const src = resolve(import.meta.dirname, '../../../..');
	const decideFile = join(src, 'lib/server/setups/decide.ts');
	const migrateFile = join(src, 'lib/server/setups/migrate-current.ts');
	const clearFile = join(src, 'lib/server/training-data/clear.ts');
	const clearingFiles = [
		clearFile,
		...globSync('lib/server/*/delete-all.ts', { cwd: src }).map((file) => join(src, file))
	];

	test('that deletes training data is found by this search', () => {
		expect(clearingFiles).toHaveLength(5);
		const reached = reachableFrom([clearFile]);
		for (const file of clearingFiles) expect(reached).toContain(file);
	});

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
		// This one also puts setups into effect, but only when the app starts.
		expect(reached).not.toContain(migrateFile);
		for (const file of clearingFiles) expect(reached).not.toContain(file);
	});

	test('is never imported by any agents’ tool', () => {
		const toolFiles = globSync('lib/server/mcp/*.ts', { cwd: src })
			.filter((file) => !file.endsWith('.test.ts'))
			.map((file) => join(src, file));
		expect(toolFiles).toContain(join(src, 'lib/server/mcp/propose-change.ts'));

		const reached = reachableFrom(toolFiles);
		expect(reached).not.toContain(decideFile);
		expect(reached).not.toContain(migrateFile);
		for (const file of clearingFiles) expect(reached).not.toContain(file);
	});
});
