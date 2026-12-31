import { isHttpError, type RequestEvent } from '@sveltejs/kit';
import { eq, getTableColumns, getTableName, is } from 'drizzle-orm';
import { getTableConfig, SQLiteTable, type SQLiteColumn } from 'drizzle-orm/sqlite-core';
import { render } from 'svelte/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { handle } from '../../../hooks.server.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import {
	accountCodeLimit,
	accountLimit,
	addressLimit,
	deviceLimit,
	forCodes
} from '#lib/server/auth/limits.ts';
import {
	addAccount,
	Device,
	everyRow,
	redirectOf,
	signedInDevice
} from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import * as schema from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { createInvite, inviteState } from '#lib/server/invites/index.ts';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
import { actions, load } from './+page.server.ts';
import Page from './+page.svelte';
import { actions as removeActions, load as loadRemove } from './[id]/remove/+page.server.ts';
import RemovePage from './[id]/remove/+page.svelte';
import { timeOf } from './when.ts';

const { invites, knownDevices, signInLimits, users } = schema;

let db: Db;
let admin: User;
let ben: User;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(async () => {
	db = createTestDb();
	admin = await addAccount(db, 'Ann', 'admin');
	ben = await addAccount(db, 'Ben');
});

type Route = (event: never) => unknown;

/** Sends a request through the hook to a load function or action, as a real one goes. */
async function send(
	device: Device,
	path: string,
	route: Route,
	{ form, id }: { form?: Record<string, string>; id?: number } = {}
) {
	const event = { ...device.event(path, form), params: { id: String(id) } } as RequestEvent;
	let data: unknown;
	let status: number | undefined;
	const redirectedTo = await redirectOf(async () => {
		try {
			await handle({
				event,
				resolve: async (event) => {
					data = await route(event as never);
					return new Response();
				}
			});
		} catch (error) {
			if (!isHttpError(error)) throw error;
			status = error.status;
		}
	});
	return { redirectedTo, status, data };
}

const makeInvite = (device: Device) =>
	send(device, '/settings/people?/invite', actions.invite as Route, { form: {} });

const cancel = (device: Device, inviteId: number) =>
	send(device, '/settings/people?/cancel', actions.cancel as Route, {
		form: { id: String(inviteId) }
	});

const openRemove = (device: Device, id: number) =>
	send(device, `/settings/people/${id}/remove`, loadRemove as Route, { id });

const remove = (device: Device, id: number) =>
	send(device, `/settings/people/${id}/remove`, removeActions.default as Route, { form: {}, id });

describe('only the admin can', () => {
	const requests: [string, (device: Device, inviteId: number) => ReturnType<typeof send>][] = [
		['open the People page', (device) => send(device, '/settings/people', load as Route)],
		['make an invite link', makeInvite],
		['cancel an invite link', cancel],
		['open the page for removing someone', (device) => openRemove(device, ben.id)],
		['remove someone', (device) => remove(device, ben.id)]
	];

	test.each(requests)('%s', async (_, request) => {
		const { id } = createInvite(db);
		const caras = signedInDevice(db, await addAccount(db, 'Cara'));
		const before = everyRow(db);

		expect(await request(new Device(), id)).toMatchObject({
			redirectedTo: '/sign-in',
			data: undefined
		});
		expect(await request(caras, id)).toMatchObject({ status: 403, data: undefined });
		expect(everyRow(db)).toEqual(before);

		expect((await request(signedInDevice(db, admin), id)).status).toBeUndefined();
	});

	test('and every action on these pages is in that list', () => {
		expect(Object.keys(actions)).toEqual(['invite', 'cancel']);
		expect(Object.keys(removeActions)).toEqual(['default']);
	});
});

/** What the People page shows, after the given action's reply. */
async function openPeople(form: unknown = null) {
	const { data } = await send(signedInDevice(db, admin), '/settings/people', load as Route);
	return render(Page, { props: { data, form } as never }).body;
}

describe('the People page', () => {
	test('shows a new link, and never again once the reply is gone', async () => {
		const { data } = await makeInvite(signedInDevice(db, admin));
		const { link } = (data as { made: { link: string } }).made;

		expect(link).toMatch(/^http:\/\/localhost\/invite\?token=[\w-]{43}$/);
		const body = await openPeople(data);
		expect(body).toContain(`>${link}<`);
		for (const words of ['Copy link', 'only shown once', 'works once', 'expires']) {
			expect(body).toContain(words);
		}
		const later = await openPeople();
		expect(later).toContain('Cancel the link made');
		expect(later).not.toContain('token=');
	});

	test('lists unused links with when they were made and when they expire', async () => {
		createInvite(db);

		const body = await openPeople();

		expect(body).toMatch(/Made today at \d\d:\d\d/);
		expect(body).toMatch(/Expires \d+ \w+( \d{4})? at \d\d:\d\d/);
	});

	test('cancelling a link stops it working and takes it off the list', async () => {
		const { id, token } = createInvite(db);

		await cancel(signedInDevice(db, admin), id);

		expect(inviteState(db, token)).toBe('cancelled');
		expect(await openPeople()).not.toContain('Cancel the link made');
	});

	test.each([
		['used', { usedAt: new Date() }],
		['expired', { expiresAt: new Date(0) }],
		['cancelled', { cancelledAt: new Date() }]
	])('leaves out a link that was already %s, and cancelling it says so', async (_, stopped) => {
		const { id } = createInvite(db);
		db.update(invites).set(stopped).where(eq(invites.id, id)).run();

		const { data: failure } = await cancel(signedInDevice(db, admin), id);

		const body = await openPeople((failure as { data: unknown }).data);
		expect(body).toContain('That link had already stopped working.');
		expect(body).not.toContain('Cancel the link made');
	});

	test('offers to remove everyone except the admin', async () => {
		const body = await openPeople();

		expect(body).toContain('Ann');
		expect(body.match(/aria-label="Remove [^"]*"/g)).toEqual(['aria-label="Remove Ben"']);
	});
});

describe('removing someone', () => {
	const allTables = Object.values(schema).filter((value) => is(value, SQLiteTable));
	/** Tables with no link to a person, and why nothing of a removed person's stays in them. */
	const notPersonal: Record<string, string> = {
		installation: 'about this copy of Ironaut',
		users: 'the account itself, which is deleted',
		sign_in_limits: 'has only hashes, and `removePerson` deletes the person’s',
		invites: "doesn't say who used one",
		connection_tokens: 'belong to a connection, and are deleted with it'
	};
	const personalTables = allTables.filter((table) => !(getTableName(table) in notPersonal));

	/** The person's own rows, as [table, rows]. */
	const rowsOf = ({ id }: User) =>
		personalTables.map((table) => {
			const { userId } = getTableColumns(table) as unknown as { userId: SQLiteColumn };
			return [getTableName(table), db.select().from(table).where(eq(userId, id)).all()] as const;
		});

	/** Gives someone a row in every table of personal data, and wrong guesses at their account. */
	function addData(user: User) {
		const userId = user.id;
		const device = signedInDevice(db, user);
		const now = new Date();

		db.insert(schema.authenticators).values({ userId, key: 'KEY', enabledAt: now }).run();
		db.insert(schema.recoveryCodes).values({ userId, codeHash: 'code' }).run();
		db.insert(schema.pendingSignIns)
			.values({ userId, tokenHash: `pending-${userId}` })
			.run();
		db.insert(schema.addedApps).values({ userId, name: 'My app', secretHash: 'secret' }).run();
		db.insert(schema.connections)
			.values({
				id: `connection-${userId}`,
				userId,
				appId: 'app',
				appName: 'Claude',
				scope: 'ironaut:read',
				lastUsedAt: now
			})
			.run();
		db.insert(schema.connectionTokens)
			.values({
				tokenHash: `token-${userId}`,
				connectionId: `connection-${userId}`,
				kind: 'refresh',
				expiresAt: now,
				details: {}
			})
			.run();
		db.insert(schema.keys)
			.values({ userId, name: 'Laptop', tokenHash: `key-${userId}`, scope: 'ironaut:read' })
			.run();
		db.insert(schema.customExercises)
			.values({
				id: `custom-${userId}`,
				userId,
				name: 'Sled push',
				equipment: 'machine',
				mainMuscles: ['quads'],
				secondaryMuscles: [],
				requestId: 'request'
			})
			.run();
		db.insert(schema.equipment)
			.values({ userId, name: 'Sled', type: 'machine', weights: {} as never })
			.run();
		db.insert(schema.setupRevisions).values({ userId, revision: 1, setup: defaultSetup }).run();
		db.insert(schema.setupProposals).values({ userId, baseRevision: 1, setup: defaultSetup }).run();
		// Both people's devices made the same IDs, which only have to be unique for each person.
		db.insert(schema.workoutSessions)
			.values({ userId, id: 'session', date: '2026-12-31', startedAt: now, setupDay: 'push' })
			.run();
		const set = {
			userId,
			sessionId: 'session',
			exercise: `custom-${userId}`,
			equipment: 'sled',
			position: 1,
			weightKg: 60,
			fullReps: 8,
			partialReps: 0,
			restPauseReps: 0,
			isWarmup: false,
			reachedFailure: false,
			setupRevision: 1,
			completedAt: now
		};
		db.insert(schema.workoutSets)
			.values({ ...set, id: 'set' })
			.run();
		db.insert(schema.workoutSetVersions)
			.values({ ...set, setId: 'set', id: 'set', isRemoved: false })
			.run();
		addWrongGuesses(limitKeysOf(user));
		return device;
	}

	/** Where wrong guesses at someone's account are counted. */
	function limitKeysOf(user: User) {
		const devices = db.select().from(knownDevices).where(eq(knownDevices.userId, user.id)).all();
		const deviceLimits = devices.map(({ tokenHash }) => deviceLimit(tokenHash, user.id));
		return [
			accountLimit(user.usernameKey),
			accountLimit(user.email!),
			accountCodeLimit(user.id),
			...deviceLimits,
			...deviceLimits.map(forCodes)
		].map(({ key }) => key);
	}

	const addWrongGuesses = (keys: string[]) =>
		db
			.insert(signInLimits)
			.values(keys.map((key) => ({ key, wrongGuesses: 1, lastGuessAt: new Date() })))
			.run();

	const limitKeys = () =>
		db
			.select({ key: signInLimits.key })
			.from(signInLimits)
			.all()
			.map(({ key }) => key)
			.sort();

	/** The tokens of everyone's connected apps. */
	const tokenHashes = () =>
		db
			.select()
			.from(schema.connectionTokens)
			.all()
			.map(({ tokenHash }) => tokenHash);

	test('every table of personal data is deleted along with its user', () => {
		for (const table of personalTables) {
			const cascadesFromUser = getTableConfig(table).foreignKeys.some((key) => {
				const { columns, foreignTable } = key.reference();
				const isUserId = columns.length === 1 && columns[0].name === 'user_id';
				return foreignTable === users && isUserId && key.onDelete === 'cascade';
			});
			const advice = 'needs `userId()` from schema.ts, or a reason in `notPersonal` here';
			expect(cascadesFromUser, `${getTableName(table)} ${advice}`).toBe(true);
		}
	});

	test('deletes everything of theirs, and leaves everyone else’s alone', async () => {
		const annsDevice = addData(admin);
		addData(ben);
		const sharedAddress = addressLimit('192.0.2.1').key;
		addWrongGuesses([sharedAddress]);
		const annsRows = rowsOf(admin);
		const annsLimits = limitKeysOf(admin);
		for (const [table, rows] of rowsOf(ben)) {
			expect(rows, `addData has to add a row to ${table}`).not.toEqual([]);
		}
		expect(limitKeys()).toHaveLength(11);
		expect(tokenHashes()).toHaveLength(2);

		expect(await remove(annsDevice, ben.id)).toMatchObject({ redirectedTo: '/settings/people' });

		expect(db.select().from(users).all()).toEqual([admin]);
		expect(rowsOf(ben).flatMap(([, rows]) => rows)).toEqual([]);
		expect(rowsOf(admin)).toEqual(annsRows);
		expect(tokenHashes()).toEqual([`token-${admin.id}`]);
		expect(limitKeys()).toEqual([...annsLimits, sharedAddress].sort());
	});

	test('stops their cookie working at once, on every device', async () => {
		const [phone, laptop] = [signedInDevice(db, ben), signedInDevice(db, ben)];
		const open = (device: Device) => send(device, '/', () => 'reached');
		expect((await open(phone)).data).toBe('reached');

		const annsDevice = signedInDevice(db, admin);
		await remove(annsDevice, ben.id);

		for (const device of [phone, laptop]) {
			expect(await open(device)).toMatchObject({ redirectedTo: '/sign-in', data: undefined });
		}
		expect((await open(annsDevice)).data).toBe('reached');
	});

	test('deletes nothing if any of it fails', async () => {
		const annsDevice = addData(admin);
		addData(ben);
		const before = everyRow(db);
		db.$client.exec(
			`CREATE TRIGGER broken AFTER DELETE ON users BEGIN SELECT RAISE(ABORT, 'broken'); END`
		);

		await expect(remove(annsDevice, ben.id)).rejects.toThrow();

		expect(everyRow(db)).toEqual(before);
	});

	test('the confirmation names them, says what’s deleted and that it can’t be undone', async () => {
		const { data } = await openRemove(signedInDevice(db, admin), ben.id);

		const { body } = render(RemovePage, { props: { data } as never });

		for (const words of ['Remove Ben?', 'account', 'workout', 'setup', 'equipment', "can't undo"]) {
			expect(body).toContain(words);
		}
		expect(db.select().from(users).all()).toHaveLength(2);
	});

	test('the admin is refused when it’s their own account', async () => {
		const device = signedInDevice(db, admin);
		const before = everyRow(db);

		expect((await openRemove(device, admin.id)).status).toBe(403);
		expect((await remove(device, admin.id)).status).toBe(403);

		expect(everyRow(db)).toEqual(before);
	});

	test('someone already removed has no confirmation page, and removing them again is fine', async () => {
		const device = signedInDevice(db, admin);
		await remove(device, ben.id);

		expect((await openRemove(device, ben.id)).status).toBe(404);
		expect((await remove(device, ben.id)).redirectedTo).toBe('/settings/people');
	});
});

test.each([
	['2026-12-26T00:05:00', 'today at 00:05'],
	['2026-12-25T23:55:00', 'yesterday at 23:55'],
	['2026-12-24T23:55:00', '24 December at 23:55'],
	['2025-12-26T12:00:00', '26 December 2025 at 12:00'],
	['2027-01-01T12:00:00', '1 January 2027 at 12:00']
])('%s, at noon on 26 December 2026, is %s', (moment, words) => {
	expect(timeOf(new Date(moment), new Date('2026-12-26T12:00:00'))).toBe(words);
});
