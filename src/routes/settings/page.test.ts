import { render } from 'svelte/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { handle } from '../../hooks.server.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import {
	addAccount,
	Device,
	everyRow,
	redirectOf,
	signedInDevice
} from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { users } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { createKey, revokeOwnKey } from '#lib/server/keys/keys.ts';
import { startConnection } from '#lib/server/oauth/connections.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import type { PageData } from './$types';
import { actions, load } from './+page.server.ts';
import Page from './+page.svelte';

let db: Db;
let ann: User;
let ben: User;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(async () => {
	db = createTestDb();
	ann = await addAccount(db, 'Ann');
	ben = await addAccount(db, 'Ben');
});

/** Sends a request through the hook to `route`, as a browser does. Returns what the route did. */
async function send<Result>(
	device: Device,
	path: string,
	route: (event: never) => Result,
	form?: Record<string, string>
) {
	let result: Awaited<Result> | undefined;
	const redirectedTo = await redirectOf(() =>
		handle({
			event: device.event(path, form),
			resolve: async (event) => {
				result = await route(event as never);
				return new Response();
			}
		})
	);
	return { result, redirectedTo };
}

/** Opens Settings, and returns the page's HTML. */
async function openSettings(device: Device) {
	const { result } = await send(device, '/settings', load);
	return render(Page, { props: { data: result as PageData, form: null, params: {} } as never })
		.body;
}

const pickUnit = (device: Device, unit: string) =>
	send(device, '/settings?/weightUnit', actions.weightUnit, { weightUnit: unit });

/** The unit that's selected on the page. */
const selectedUnit = async (device: Device) =>
	(await openSettings(device))
		.match(/<input[^>]*>/g)
		?.filter((input) => input.includes('name="weightUnit"') && input.includes('checked'))
		.map((input) => input.match(/value="([^"]*)"/)?.[1]);

const isSignedIn = async (device: Device) =>
	(await send(device, '/settings', load)).redirectedTo === undefined;

test('Settings needs sign-in', async () => {
	expect(await send(new Device(), '/settings', load)).toEqual({
		result: undefined,
		redirectedTo: '/sign-in'
	});
});

test('the page has the units, Appearance, the links to equipment and password, and signing out', async () => {
	const body = await openSettings(signedInDevice(db, ann));

	for (const part of [
		'aria-label="Weight unit"',
		'aria-label="Appearance"',
		'Match device',
		'href="/settings/equipment"',
		'href="/settings/import"',
		'href="/settings/password"',
		'href="/settings/two-factor"',
		'href="/settings/connections"',
		'Nothing is connected',
		'action="?/signOutEverywhere"'
	]) {
		expect(body).toContain(part);
	}
});

test('has a button back to Setup', async () => {
	const body = await openSettings(signedInDevice(db, ann));

	expect(body).toContain('aria-label="Back to Setup"');
	expect(body).toContain('href="/setups"');
});

test('the link to GitHub is below everything else', async () => {
	const body = await openSettings(signedInDevice(db, ann));

	expect(body.indexOf('aria-label="Ironaut on GitHub"')).toBeGreaterThan(
		body.indexOf('action="?/signOutEverywhere"')
	);
});

test('Clear data is linked on its own, between signing out everywhere and the version', async () => {
	const body = await openSettings(signedInDevice(db, ann));

	const link = body.indexOf('href="/settings/clear-data"');
	expect(link).toBeGreaterThan(body.indexOf('action="?/signOutEverywhere"'));
	expect(link).toBeLessThan(body.indexOf('aria-label="Ironaut on GitHub"'));
	expect(body).toContain('>Clear data<');
	// It has a card to itself.
	const fromCard = body.slice(body.lastIndexOf('class="card', link));
	const untilVersion = fromCard.slice(0, fromCard.indexOf('aria-label="Ironaut on GitHub"'));
	expect(untilVersion.split('<a ')).toHaveLength(3);
});

test('only the admin sees the link to People', async () => {
	const admin = await addAccount(db, 'Cara', 'admin');

	expect(await openSettings(signedInDevice(db, admin))).toContain('href="/settings/people"');
	expect(await openSettings(signedInDevice(db, ann))).not.toContain('/settings/people');
});

const connect = (user: User, appName: string) =>
	startConnection(db, { userId: user.id, appId: 'app', appName, scope: 'ironaut:read' });

const makeKey = (user: User) =>
	createKey(db, { userId: user.id, name: 'Claude Code', scope: 'ironaut:read' });

/** The quieter line of the Connections row. */
const connectionsDetail = async (device: Device) =>
	(await openSettings(device)).match(
		/>Connections<\/span>.*?<span class="detail[^"]*">([^<]*)</s
	)?.[1];

test("names the person's connected apps once each, and nobody else's", async () => {
	connect(ann, 'Claude');
	connect(ann, 'Claude');
	connect(ben, "Ben's app");

	expect(await connectionsDetail(signedInDevice(db, ann))).toBe('Claude');
});

test.each([
	[1, '1 key'],
	[2, '2 keys']
])('with %i of them and no apps, counts the keys as "%s"', async (count, detail) => {
	for (let made = 0; made < count; made++) makeKey(ann);

	expect(await connectionsDetail(signedInDevice(db, ann))).toBe(detail);
});

test('names the connected apps and counts the keys', async () => {
	connect(ann, 'Claude');
	connect(ann, 'ChatGPT');
	makeKey(ann);
	makeKey(ann);

	const detail = await connectionsDetail(signedInDevice(db, ann));

	expect(detail).toContain('Claude');
	expect(detail).toContain('ChatGPT');
	expect(detail).toMatch(/ and 2 keys$/);
});

test("doesn't count revoked keys or other people's", async () => {
	revokeOwnKey(db, ann.id, makeKey(ann).id);
	makeKey(ben);
	const device = signedInDevice(db, ann);

	expect(await connectionsDetail(device)).toBe('Nothing is connected');

	makeKey(ann);

	expect(await connectionsDetail(device)).toBe('1 key');
});

describe('the weight unit', () => {
	test('is kg for a new account', async () => {
		expect(await selectedUnit(signedInDevice(db, ann))).toEqual(['kg']);
	});

	test("is still set on the person's other devices, and is theirs only", async () => {
		const [phone, laptop] = [signedInDevice(db, ann), signedInDevice(db, ann)];

		await pickUnit(phone, 'lb');

		expect(await selectedUnit(phone)).toEqual(['lb']);
		expect(await selectedUnit(laptop)).toEqual(['lb']);
		expect(await selectedUnit(signedInDevice(db, ben))).toEqual(['kg']);
	});

	test('can go back to kg', async () => {
		const device = signedInDevice(db, ann);
		await pickUnit(device, 'lb');

		await pickUnit(device, 'kg');

		expect(weightUnit(db, ann.id)).toBe('kg');
	});

	test.each(['st', 'KG', ''])('%j is refused and changes nothing', async (unit) => {
		const device = signedInDevice(db, ann);
		await pickUnit(device, 'lb');
		const before = everyRow(db);

		const { result } = await pickUnit(device, unit);

		expect(result).toMatchObject({ status: 400 });
		expect(everyRow(db)).toEqual(before);
	});

	test('changes nothing else in the database', async () => {
		const device = signedInDevice(db, ann);
		const before = everyRow(db);

		await pickUnit(device, 'lb');

		expect(everyRow(db)).toEqual({ ...before, users: [{ ...ann, weightUnit: 'lb' }, ben] });
	});
});

test('"Sign out of all devices" ends every session of the person, and nobody else\'s', async () => {
	const [phone, laptop] = [signedInDevice(db, ann), signedInDevice(db, ann)];
	const bens = signedInDevice(db, ben);

	const { redirectedTo } = await send(
		phone,
		'/settings?/signOutEverywhere',
		actions.signOutEverywhere,
		{}
	);

	expect(redirectedTo).toBe('/sign-in');
	expect(phone.jar.has('__Host-session') || phone.jar.has('session')).toBe(false);
	expect(await isSignedIn(phone)).toBe(false);
	expect(await isSignedIn(laptop)).toBe(false);
	expect(await isSignedIn(bens)).toBe(true);
	expect(db.select().from(users).all()).toEqual([ann, ben]);
});
