import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { handle } from '../../../hooks.server.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import { setPassword } from '#lib/server/auth/reset.ts';
import { signedInUser } from '#lib/server/auth/sessions.ts';
import { checkPassword } from '#lib/server/auth/sign-in.ts';
import {
	addAccount,
	Device,
	everyRow,
	PASSWORD,
	redirectOf,
	signedInDevice
} from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { connections, keys, sessions, users } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { createKey } from '#lib/server/keys/keys.ts';
import { startConnection } from '#lib/server/oauth/connections.ts';
import { actions } from './+page.server.ts';
import Page from './+page.svelte';

let db: Db;
let ann: User;
let ben: User;
let device: Device;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

const NEW_PASSWORD = 'a new password, with spaces ';

beforeEach(async () => {
	db = createTestDb();
	ann = await addAccount(db, 'Ann');
	ben = await addAccount(db, 'Ben');
	device = signedInDevice(db, ann);
});

interface Failure {
	status: number;
	data: { problems: Record<string, string> };
}

/** Sends the form through the hook, as a browser does. */
async function changePassword(form: Record<string, string> = {}, from = device) {
	let failure: Failure | undefined;
	const redirectedTo = await redirectOf(() =>
		handle({
			event: from.event('/settings/password', {
				currentPassword: PASSWORD,
				newPassword: NEW_PASSWORD,
				...form
			}),
			resolve: async (event) => {
				failure = (await actions.default(event as never)) as unknown as Failure;
				return new Response();
			}
		})
	);
	return { failure, redirectedTo };
}

const signsIn = async (login: string, password: string) =>
	'user' in (await checkPassword(db, new Device().event('/sign-in'), login, password));

const accountsAndSessions = () => [users, sessions].map((table) => db.select().from(table).all());

test('needs sign-in', async () => {
	expect(await changePassword({}, new Device())).toEqual({
		failure: undefined,
		redirectedTo: '/sign-in'
	});
});

test('the new password signs in and the old one does not', async () => {
	expect(await changePassword()).toEqual({ failure: undefined, redirectedTo: '/settings' });

	expect(await signsIn('ann', NEW_PASSWORD)).toBe(true);
	expect(await signsIn('ann@example.com', NEW_PASSWORD)).toBe(true);
	expect(await signsIn('ann', PASSWORD)).toBe(false);
});

test("this device stays signed in, and only the person's other sessions end", async () => {
	const other = signedInDevice(db, ann);
	const bens = signedInDevice(db, ben);

	await changePassword();

	expect(signedInUser(db, device.cookies)?.id).toBe(ann.id);
	expect(signedInUser(db, other.cookies)).toBeNull();
	expect(signedInUser(db, bens.cookies)?.id).toBe(ben.id);
});

test("it ends the person's keys and connections, and nobody else's", async () => {
	for (const { id: userId } of [ann, ann, ben]) {
		createKey(db, { userId, name: 'Laptop', scope: 'ironaut:read' });
		startConnection(db, { userId, appId: 'app', appName: 'Claude', scope: 'ironaut:read' });
	}

	await changePassword({ currentPassword: 'wrong' });
	expect(db.select().from(keys).all()).toHaveLength(3);

	await changePassword();
	expect(db.select().from(keys).all()).toMatchObject([{ userId: ben.id }]);
	expect(db.select().from(connections).all()).toMatchObject([{ userId: ben.id }]);
});

test.each([
	[{ currentPassword: 'wrong' }, 'currentPassword', "That isn't your current password."],
	[{ newPassword: 'too short' }, 'newPassword', 'Use at least 15 characters.'],
	[{ newPassword: 'a'.repeat(1001) }, 'newPassword', 'Use at most 1000 characters.']
])('%o is refused by its field and changes nothing', async (form, field, reason) => {
	signedInDevice(db, ann);
	const before = accountsAndSessions();

	const { failure } = await changePassword(form);

	expect(failure).toMatchObject({ status: 400, data: { problems: { [field]: reason } } });
	const { body } = render(Page, { props: { form: failure!.data, data: {}, params: {} } as never });
	const invalidInputs = body.match(/<input[^>]*aria-invalid="true"[^>]*>/g);
	expect(invalidInputs).toEqual([expect.stringContaining(`name="${field}"`)]);
	expect(body.replaceAll('&#39;', "'")).toContain(reason);
	expect(accountsAndSessions()).toEqual(before);
});

test('wrong current passwords count towards the limit on guesses', async () => {
	for (let i = 0; i < 5; i++) await changePassword({ currentPassword: 'wrong' });

	const { failure } = await changePassword();

	expect(failure?.data.problems.currentPassword).toContain('Too many wrong guesses');
	expect(db.select().from(users).all()).toEqual([ann, ben]);
});

test("an account named in the form is ignored, and only the signed-in person's changes", async () => {
	await changePassword({ username: 'Ben', id: String(ben.id), userId: String(ben.id) });

	expect(await signsIn('ann', NEW_PASSWORD)).toBe(true);
	expect(await signsIn('ben', PASSWORD)).toBe(true);
});

test("a change that was checked before a reset doesn't undo the reset", async () => {
	await setPassword(db, ann, 'set by the reset command');
	const before = everyRow(db);

	const ownChange = { keptSession: undefined, checkedPasswordHash: ann.passwordHash };
	expect(await setPassword(db, ann, NEW_PASSWORD, ownChange)).toBe(false);

	expect(everyRow(db)).toEqual(before);
});
