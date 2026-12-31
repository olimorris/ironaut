import { TOTP } from 'otpauth';
import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { handle } from '../../../../hooks.server.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import {
	addAccount,
	Device,
	PASSWORD,
	redirectOf,
	signedInDevice
} from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { authenticators, keys } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { openWithKey } from '#lib/server/keys/keys.ts';
import { actions, load } from './+page.server.ts';
import Page from './+page.svelte';

let db: Db;
let ann: User;
let device: Device;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

const PATH = '/settings/connections/new-key';
const READ_ONLY = 'ironaut:read';
const READ_AND_PROPOSE = 'ironaut:read ironaut:propose';

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T12:00:00Z') });
	vi.stubEnv('ORIGIN', 'https://ironaut.example.com');
	db = createTestDb();
	ann = await addAccount(db, 'Ann');
	device = signedInDevice(db, ann);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
});

interface Reply {
	status?: number;
	data?: { problems: Record<string, string> };
	made?: { id: string; token: string };
}

/** Sends a request through the hook to the page or its action, as a real one goes. */
async function send(run: (event: never) => unknown, form?: Record<string, string>, from = device) {
	const headers: Record<string, string> = {};
	let result: unknown;
	await handle({
		event: {
			...from.event(PATH, form),
			setHeaders: (values: object) => Object.assign(headers, values)
		} as never,
		resolve: async (event) => {
			result = await run(event as never);
			return new Response();
		}
	});
	return { result, headers };
}

/** Sends the form, filled in correctly apart from `changes`. */
async function makeKey(changes: Record<string, string> = {}, from = device) {
	const form = { name: 'Laptop', scope: READ_ONLY, password: PASSWORD, ...changes };
	const { result, headers } = await send(actions.default, form, from);
	return { ...(result as Reply), headers };
}

/** What the page shows after the given reply, without Svelte's markers. */
async function show(form: unknown = null) {
	const { result: data } = await send(load);
	const { body } = render(Page, { props: { data, form } as never });
	return body
		.replace(/<!--.*?-->/g, '')
		.replaceAll('&quot;', '"')
		.replaceAll('&lt;', '<');
}

/** Each access level the form offers, and whether it's selected. */
const levelsIn = (body: string) =>
	[...body.matchAll(/<input[^>]*name="scope"[^>]*>/g)].map(([input]) => [
		/value="([^"]*)"/.exec(input)![1],
		input.includes(' checked')
	]);

/** Turns 2FA on for Ann. Returns a function that gives the code her app shows. */
function turnOnTwoFactor() {
	const key = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
	db.insert(authenticators).values({ userId: ann.id, key, enabledAt: new Date() }).run();
	return () => new TOTP({ secret: key }).generate();
}

const allKeys = () => db.select().from(keys).all();

test('shows the key only in the reply that makes it, with the setup for each tool', async () => {
	const reply = await makeKey({ name: ' Laptop ' });
	const { token } = reply.made!;

	expect(reply.headers).toEqual({ 'cache-control': 'no-store' });
	expect(token).toMatch(/^ironaut_[\w-]{43}$/);
	expect(openWithKey(db, token)).toMatchObject({
		userId: ann.id,
		name: 'Laptop',
		scope: READ_ONLY
	});
	const body = await show(reply);
	const mcp = 'https://ironaut.example.com/mcp';
	for (const text of [
		`>${token}<`,
		`claude mcp add --transport http --scope user ironaut ${mcp} --header "Authorization: Bearer ${token}"`,
		`export IRONAUT_KEY="${token}"\ncodex mcp add ironaut --url ${mcp} --bearer-token-env-var IRONAUT_KEY`,
		`[mcp_servers.ironaut]\nurl = "${mcp}"\nbearer_token_env_var = "IRONAUT_KEY"`,
		`>${mcp}<`,
		`>Authorization: Bearer ${token}<`
	]) {
		expect(body).toContain(text);
	}
	expect(await show()).not.toContain('ironaut_');
});

test('without ORIGIN, the setup has the address the page was opened at', async () => {
	vi.stubEnv('ORIGIN', undefined);

	expect(await show(await makeKey())).toContain('ironaut http://localhost/mcp ');
});

test('offers both access levels, and keeps the one picked after a mistake', async () => {
	expect(levelsIn(await show())).toEqual([
		[READ_ONLY, true],
		[READ_AND_PROPOSE, false]
	]);

	const refused = await makeKey({ scope: READ_AND_PROPOSE, password: 'wrong' });
	expect(levelsIn(await show(refused.data))).toEqual([
		[READ_ONLY, false],
		[READ_AND_PROPOSE, true]
	]);

	const made = await makeKey({ scope: READ_AND_PROPOSE });
	expect(allKeys()).toMatchObject([{ scope: READ_AND_PROPOSE }]);
	expect((await show(made)).replace(/\s+/g, ' ')).toContain(
		'equipment and exercises, suggest changes to your setup, and add exercises and log workouts straight away.'
	);
});

test('warns that a Read only key can only read', async () => {
	const made = await makeKey({ scope: READ_ONLY });

	expect((await show(made)).replace(/\s+/g, ' ')).toContain('equipment and exercises.');
});

test.each([
	['no name', { name: ' ' }, 'name'],
	['a name that is too long', { name: 'x'.repeat(51) }, 'name'],
	['a wrong password', { password: 'wrong' }, 'password']
])('%s makes no key, and says so by its field', async (_, changes, field) => {
	const { status, data } = await makeKey(changes as Record<string, string>);

	expect(status).toBe(400);
	expect(Object.keys(data!.problems)).toEqual([field]);
	const invalidInputs = (await show(data)).match(/<input[^>]*aria-invalid="true"[^>]*>/g);
	expect(invalidInputs).toEqual([expect.stringContaining(`name="${field}"`)]);
	expect(allKeys()).toEqual([]);
});

test.each(['', 'ironaut:propose', 'ironaut:read other'])(
	'the scope "%s" is refused',
	async (scope) => {
		await expect(makeKey({ scope })).rejects.toMatchObject({ status: 400 });

		expect(allKeys()).toEqual([]);
	}
);

test('needs sign-in', async () => {
	expect(await redirectOf(() => makeKey({}, new Device()))).toBe('/sign-in');

	expect(allKeys()).toEqual([]);
});

test('wrong passwords make the right one wait', async () => {
	for (let i = 0; i < 5; i++) await makeKey({ password: 'wrong' });

	expect((await makeKey()).data?.problems.password).toContain('Too many wrong guesses');
	expect(allKeys()).toEqual([]);
});

test('with 2FA on it needs a code, and wrong codes make the right one wait', async () => {
	expect(await show()).not.toContain('name="code"');
	const code = turnOnTwoFactor();
	expect(await show()).toContain('name="code"');

	expect((await makeKey()).data?.problems).toHaveProperty('code');
	expect(allKeys()).toEqual([]);
	expect(await makeKey({ code: code() })).toHaveProperty('made');

	vi.setSystemTime(Date.now() + 60_000);
	for (let i = 0; i < 5; i++) await makeKey({ code: 'wrong' });
	expect((await makeKey({ code: code() })).data?.problems.code).toContain('Too many wrong guesses');
	expect(allKeys()).toHaveLength(1);
});

test("a mistake in the name doesn't use the code up", async () => {
	const code = turnOnTwoFactor()();

	await makeKey({ name: '', code });

	expect(await makeKey({ code })).toHaveProperty('made');
});
