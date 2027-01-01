import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { handle } from '../../../hooks.server.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import { addAccount, Device, redirectOf, signedInDevice } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { connections, keys } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { createKey, openWithKey } from '#lib/server/keys/keys.ts';
import { startConnection } from '#lib/server/oauth/connections.ts';
import type { PageData } from './$types';
import { actions, load } from './+page.server.ts';
import Page from './+page.svelte';
import { recently } from './when.ts';

let db: Db;
let ann: User;
let ben: User;
let device: Device;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

const DAY = 24 * 60 * 60 * 1000;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T12:00:00Z') });
	vi.stubEnv('ORIGIN', 'https://ironaut.example.com');
	db = createTestDb();
	ann = await addAccount(db, 'Ann');
	ben = await addAccount(db, 'Ben');
	device = signedInDevice(db, ann);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
});

/** Sends a request through the hook to the page or its action, as a real one goes. */
async function send<T>(run: (event: never) => T, form?: Record<string, string>, from = device) {
	let result: unknown;
	await handle({
		event: from.event(`/settings/connections${form ? '?/disconnect' : ''}`, form),
		resolve: async (event) => {
			result = await run(event as never);
			return new Response();
		}
	});
	return result as Awaited<T>;
}

/** What the page shows, without Svelte's markers. */
async function show() {
	const data = (await send(load)) as PageData;
	const { body } = render(Page, { props: { data } as never });
	return body.replace(/<!--.*?-->/g, '').replace(/\s+/g, ' ');
}

const rowsIn = (body: string) =>
	[...body.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(([, row]) => row.replace(/<[^>]*>/g, ' '));

const connect = (user: User, appName: string, scope = 'ironaut:read') =>
	startConnection(db, { userId: user.id, appId: 'app', appName, scope });

const disconnect = (id: string, from = device) => send(actions.disconnect, { id }, from);

const allConnections = () => db.select().from(connections).all();

describe('the list', () => {
	test("has the person's live connections, and nobody else's", async () => {
		const { id } = connect(ann, 'Expired app');
		connect(ann, 'Claude');
		connect(ann, 'Another app', 'ironaut:read ironaut:propose');
		connect(ben, "Ben's app");
		// Making a connection deletes expired ones, so this expires after the last is made.
		const lastUsedAt = new Date(Date.now() - 90 * DAY);
		db.update(connections).set({ lastUsedAt }).where(eq(connections.id, id)).run();

		const rows = rowsIn(await show());

		expect(rows).toHaveLength(2);
		expect(rows.find((row) => row.includes('Claude'))).toMatch(
			/Read only .*Added 26 Dec 2026, \d\d:\d\d .*Last used just now/
		);
		expect(rows.find((row) => row.includes('Another app'))).toContain('Read and propose');
	});

	test('is newest first', async () => {
		connect(ann, 'Older');
		vi.setSystemTime(Date.now() + DAY);
		connect(ann, 'Newer');

		const rows = rowsIn(await show());

		expect(rows[0]).toContain('Newer');
		expect(rows[1]).toContain('Older');
	});

	test('says so when nothing is connected', async () => {
		connect(ben, "Ben's app");

		expect(await show()).toContain('Nothing is connected');
	});
});

describe('connecting a built-in app', () => {
	test('shows the address to enter', async () => {
		expect(await show()).toMatch(/<code[^>]*>https:\/\/ironaut\.example\.com\/mcp<\/code>/);
	});

	test('without ORIGIN, says that connecting is off, and still lists what is connected', async () => {
		vi.stubEnv('ORIGIN', undefined);
		connect(ann, 'Claude');

		const body = await show();

		expect(body).toContain('Connecting apps is off');
		expect(body).not.toContain('/mcp');
		expect(rowsIn(body)).toHaveLength(1);
	});
});

describe('disconnecting', () => {
	test('asks first', async () => {
		connect(ann, 'Claude');

		const body = await show();

		// The form that disconnects is only in the panel, which the button opens.
		expect(body).toMatch(/<button[^>]*aria-haspopup="dialog"/);
		expect(body).toContain('aria-label="Disconnect Claude, added 26 Dec 2026');
		expect(body).not.toContain('action="?/disconnect"');
	});

	test('needs no password, and ends only the one chosen', async () => {
		const chosen = connect(ann, 'Claude');
		const kept = connect(ann, 'Claude');

		expect(await disconnect(chosen.id)).toBeUndefined();

		expect(allConnections()).toEqual([kept]);
	});

	test("can't end someone else's connection", async () => {
		const theirs = connect(ben, 'Claude');

		expect(await disconnect(theirs.id)).toMatchObject({ status: 404 });

		expect(allConnections()).toEqual([theirs]);
	});

	test('needs sign-in', async () => {
		const mine = connect(ann, 'Claude');

		expect(await redirectOf(() => disconnect(mine.id, new Device()))).toBe('/sign-in');

		expect(allConnections()).toEqual([mine]);
	});
});

const addKey = (user: User, name: string, scope = 'ironaut:read') =>
	createKey(db, { userId: user.id, name, scope });

const allKeys = () => db.select().from(keys).all();

describe('the list of keys', () => {
	test("has the person's own, with what each can do and when it was used", async () => {
		addKey(ann, 'Unused key', 'ironaut:read ironaut:propose');
		openWithKey(db, addKey(ann, 'Used key').token);
		addKey(ben, "Ben's key");

		const rows = rowsIn(await show());

		expect(rows).toHaveLength(2);
		expect(rows.find((row) => row.includes('Unused key'))).toMatch(
			/Read and propose .*Added 26 Dec 2026, \d\d:\d\d .*Never used/
		);
		expect(rows.find((row) => row.includes('Used key'))).toMatch(
			/Read only .*Added 26 Dec 2026, \d\d:\d\d .*Last used just now/
		);
	});

	test('links to making one, and never sends a hash to the page', async () => {
		addKey(ann, 'Laptop');

		expect(await show()).toContain('href="/settings/connections/new-key"');
		expect(JSON.stringify(await send(load))).not.toContain(allKeys()[0].tokenHash);
	});
});

describe('revoking a key', () => {
	const revoke = (id: string, from = device) => send(actions.revokeKey, { id }, from);

	test('asks first, and revokes only the one chosen', async () => {
		const chosen = addKey(ann, 'Laptop');
		const kept = addKey(ann, 'Desktop');
		const body = await show();
		expect(body).toContain('aria-label="Revoke Laptop, added 26 Dec 2026');
		expect(body).not.toContain('action="?/revokeKey"');

		expect(await revoke(chosen.id)).toBeUndefined();

		expect(allKeys()).toMatchObject([{ id: kept.id }]);
	});

	test("can't be done to someone else's, or signed out", async () => {
		const { id } = addKey(ben, 'Laptop');

		expect(await revoke(id)).toMatchObject({ status: 404 });
		expect(await redirectOf(() => revoke(id, new Device()))).toBe('/sign-in');

		expect(allKeys()).toHaveLength(1);
	});
});

test.each([
	['2026-12-26T11:59:30', 'just now'],
	['2026-12-26T11:59:00', '1 minute ago'],
	['2026-12-26T11:00:01', '59 minutes ago'],
	['2026-12-26T11:00:00', 'today at 11:00'],
	['2026-12-26T00:00:00', 'today at 00:00'],
	['2026-12-25T23:59:00', 'yesterday at 23:59'],
	['2026-12-24T23:59:00', '24 Dec 2026, 23:59']
])('something used at %s, at noon on the 26th, was used %s', (used, said) => {
	expect(recently(new Date(used), new Date('2026-12-26T12:00:00'))).toBe(said);
});
