import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { handle, init } from './hooks.server.ts';
import { finishSignIn } from './lib/server/auth/sign-in.ts';
import { addAccount, Device, redirectOf } from './lib/server/auth/testing.ts';
import { getDb, type Db } from './lib/server/db/index.ts';
import { installation } from './lib/server/db/schema.ts';
import { createTestDb } from './lib/server/db/testing.ts';

const env = vi.hoisted(() => ({ building: false, dev: true }));
/** Used in place of the database at `DATABASE_PATH`, in the tests that set it. */
let testDb: Db | undefined;

vi.mock('$app/env', () => ({
	get dev() {
		return env.dev;
	},
	get building() {
		return env.building;
	}
}));
vi.mock(import('./lib/server/db/index.ts'), async (original) => {
	const real = await original();
	return { ...real, getDb: () => testDb ?? real.getDb() };
});

afterEach(() => {
	testDb = undefined;
	env.building = false;
	env.dev = true;
});

describe('starting', () => {
	let dir: string;

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'ironaut-'));
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		vi.restoreAllMocks();
		rmSync(dir, { recursive: true });
	});

	// The server exits when `init` throws.
	test('fails without DATABASE_PATH', () => {
		vi.stubEnv('DATABASE_PATH', undefined);

		expect(() => init()).toThrow('DATABASE_PATH is not set');
	});

	test('migrates the database at DATABASE_PATH, writes to it and prints a setup code', () => {
		vi.stubEnv('DATABASE_PATH', join(dir, 'test.db'));
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});

		init();

		const db = getDb();
		const rows = db.select().from(installation).all();
		db.$client.close();
		expect(rows).toEqual([{ id: 1, createdAt: expect.any(Date) }]);
		expect(log.mock.calls.flat().join('\n')).toContain('enter this setup code');
	});

	test.each([
		{ server: 'the built app', dev: false, scheduled: true },
		{ server: 'the dev server', dev: true, scheduled: false }
	])('nightly backups on $server: $scheduled', ({ dev, scheduled }) => {
		env.dev = dev;
		vi.stubEnv('BACKUPS_PATH', dir);
		vi.spyOn(console, 'log').mockImplementation(() => {});
		testDb = createTestDb();

		init();

		expect(existsSync(join(dir, 'next-nightly-due.txt'))).toBe(scheduled);
	});
});

describe('requests', () => {
	let db: Db;

	beforeEach(() => {
		db = testDb = createTestDb();
	});

	async function signedInDevice() {
		const device = new Device();
		finishSignIn(db, device.cookies, await addAccount(db));
		return device;
	}

	/** Sends a request through the hook. `reached` is whether it got past it to the route. */
	async function send(
		device: Device,
		path: string,
		options: { form?: Record<string, string>; remote?: boolean; reply?: Response } = {}
	) {
		const event = device.event(path, options.form);
		const request = { ...event, isRemoteRequest: options.remote ?? false };
		let reached = false;
		let response: Response | undefined;
		const redirectedTo = await redirectOf(async () => {
			response = await handle({
				event: request as typeof event,
				resolve: async () => {
					reached = true;
					return options.reply ?? new Response();
				}
			});
		});
		const cacheControl = response?.headers.get('cache-control');
		return { reached, status: response?.status, redirectedTo, cacheControl };
	}

	describe('signed out', () => {
		// Neither of these exists, and neither is on the public list. So this fails if routes are ever
		// open unless someone remembers to close them.
		test('a made-up page is closed', async () => {
			expect(await send(new Device(), '/made-up-page')).toMatchObject({
				reached: false,
				redirectedTo: '/sign-in'
			});
		});

		test('a made-up API route is closed', async () => {
			expect(await send(new Device(), '/api/made-up')).toMatchObject({
				reached: false,
				status: 401
			});
		});

		test.each([
			'/',
			'/sign-in/more',
			'/setup-2',
			'/invite/more',
			'/health/more',
			'/%73ign-in',
			'/apiary'
		])('%s is closed', async (path) => {
			expect(await send(new Device(), path)).toMatchObject({
				reached: false,
				redirectedTo: '/sign-in'
			});
		});

		test('a form action is closed', async () => {
			expect(await send(new Device(), '/?/signOut', { form: {} })).toMatchObject({
				reached: false,
				redirectedTo: '/sign-in'
			});
		});

		// SvelteKit takes a remote call's path from a header, so anyone can say it came from /sign-in.
		test('a remote function is closed, even when called from a public page', async () => {
			expect((await send(new Device(), '/sign-in', { remote: true })).reached).toBe(false);
		});

		test.each(['/setup', '/sign-in', '/invite', '/health'])('%s is open', async (path) => {
			expect(await send(new Device(), path)).toMatchObject({ reached: true, cacheControl: null });
		});

		test('a made-up session cookie is no use', async () => {
			const device = new Device();
			device.jar.set('session', 'made-up');

			expect((await send(device, '/')).reached).toBe(false);
		});
	});

	describe('signed in', () => {
		test.each(['/made-up-page', '/api/made-up'])('%s can be reached', async (path) => {
			expect((await send(await signedInDevice(), path)).reached).toBe(true);
		});

		test.each(['/', '/api/made-up', '/health'])("%s isn't kept by the browser", async (path) => {
			const { cacheControl } = await send(await signedInDevice(), path);

			expect(cacheControl).toBe('private, no-store');
		});

		test('a route can set its own cache-control', async () => {
			const reply = new Response(null, { headers: { 'cache-control': 'max-age=60' } });

			const { cacheControl } = await send(await signedInDevice(), '/', { reply });

			expect(cacheControl).toBe('max-age=60');
		});
	});

	describe('while building', () => {
		beforeEach(() => {
			env.building = true;
		});

		test("a page that needs sign-in can't be prerendered", async () => {
			await expect(send(new Device(), '/made-up-page')).rejects.toThrow(
				"/made-up-page needs sign-in, so it can't be prerendered"
			);
		});

		test('a public page can', async () => {
			expect((await send(new Device(), '/health')).reached).toBe(true);
		});
	});
});
