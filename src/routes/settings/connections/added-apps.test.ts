import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { handle } from '../../../hooks.server.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import { addAccount, signedInDevice, type Device } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { addedApps } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { addApp } from '#lib/server/oauth/added-apps.ts';
import { startConnection } from '#lib/server/oauth/connections.ts';
import { actions as listActions, load as loadList } from './+page.server.ts';
import ListPage from './+page.svelte';
import { actions as appActions, load as loadAppPage } from './apps/[id]/+page.server.ts';
import AppPage from './apps/[id]/+page.svelte';
import { actions as newAppActions, load as loadNewAppPage } from './new-app/+page.server.ts';
import NewAppPage from './new-app/+page.svelte';

/** The screens for apps a person adds. How those apps connect is tested in `server/oauth/`. */

let db: Db;
let ann: User;
let ben: User;
let device: Device;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

const LIST = '/settings/connections';
const CALLBACK = 'https://oauth-redirect.example.com/r/custom-mcp-1';
const MCP = 'https://ironaut.example.com/mcp';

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

/** Sends a request from Ann through the hook to a page or its action, as a real one goes. */
async function send<T>(run: (event: never) => T, path: string, form?: Record<string, string>) {
	let result: unknown;
	const params = { id: /\/apps\/([^?]+)/.exec(path)?.[1] };
	await handle({
		event: { ...device.event(path, form), params, setHeaders: () => {} } as never,
		resolve: async (event) => {
			result = await run(event as never);
			return new Response();
		}
	});
	return result as Awaited<T>;
}

/** What a page shows, without Svelte's markers. */
const html = (page: unknown, data: unknown, form: unknown = null) =>
	render(page as typeof ListPage, { props: { data, form } as never })
		.body.replace(/<!--.*?-->/g, '')
		.replace(/\s+/g, ' ');

const showList = async () => html(ListPage, await send(loadList, LIST));

const showNewAppPage = async (form?: unknown) =>
	html(NewAppPage, await send(loadNewAppPage, `${LIST}/new-app`), form);

const showAppPage = async (id: string, form?: unknown) =>
	html(AppPage, await send(loadAppPage, `${LIST}/apps/${id}`), form);

interface AddReply {
	data?: { problems: { name?: string; redirectUri?: string } };
	made?: { id: string; secret: string };
}

const addOnPage = async (name: string, redirectUri: string) =>
	(await send(newAppActions.addApp, `${LIST}/new-app?/addApp`, { name, redirectUri })) as AddReply;

const saveAddress = (id: string, redirectUri: string) =>
	send(appActions.saveAddress, `${LIST}/apps/${id}?/saveAddress`, { redirectUri });

const removeApp = (id: string) => send(listActions.removeApp, `${LIST}?/removeApp`, { id });

const added = (user: User, name: string, redirectUri: string | null = CALLBACK) =>
	addApp(db, { userId: user.id, name, redirectUri });

const allApps = () => db.select().from(addedApps).all();

/** What the redirect address field starts with. */
const addressIn = (body: string) =>
	/<input[^>]*name="redirectUri"[^>]*>/.exec(body)![0].match(/ value="([^"]*)"/)?.[1];

test('are listed with their state, a link to give the address, and Remove', async () => {
	const waiting = added(ann, 'Waiting', null);
	const unused = added(ann, 'Unused');
	const used = added(ann, 'Used');
	startConnection(db, { userId: ann.id, appId: used.id, appName: 'Used', scope: 'ironaut:read' });
	added(ben, "Ben's app");

	const body = await showList();

	const section = body.slice(body.indexOf('Apps you added</h2>'));
	const rows = [...section.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(([, row]) => row);
	expect(rows).toHaveLength(3);
	for (const [{ id }, name, state, link] of [
		[waiting, 'Waiting', '>It still needs its redirect address<', 'Add its redirect address'],
		[unused, 'Unused', '>Not connected<', 'Change its redirect address'],
		[used, 'Used', '>Connected<', 'Change its redirect address']
	] as const) {
		const row = rows.find((row) => row.includes(`href="${LIST}/apps/${id}"`));
		expect(row).toContain(state);
		expect(row).toContain(link);
		expect(row).toContain(`aria-label="Remove ${name}, added 26 Dec 2026`);
	}
	expect(body).not.toContain("Ben's app");
	expect(JSON.stringify(await send(loadList, LIST))).not.toContain(allApps()[0].secretHash);
});

test('with none added, there is a way to add one', async () => {
	expect(await showList()).toContain(`href="${LIST}/new-app"`);
});

test('removing one asks first', async () => {
	added(ann, 'Gemini');

	const body = await showList();

	// The form that removes it is only in the panel, which the button opens.
	expect(body).toMatch(/<button[^>]*aria-haspopup="dialog"/);
	expect(body).not.toContain('action="?/removeApp"');
});

test("removing one needs no password, and can't remove someone else's", async () => {
	const mine = added(ann, 'Mine');
	const theirs = added(ben, 'Theirs');

	expect(await removeApp(theirs.id)).toMatchObject({ status: 404 });
	expect(await removeApp(mine.id)).toBeUndefined();

	expect(allApps()).toMatchObject([{ id: theirs.id }]);
});

test('a new one shows its secret, ID and our address to copy, and the secret only once', async () => {
	const reply = await addOnPage('Gemini', CALLBACK);
	const { id, secret } = reply.made!;

	const body = await showNewAppPage(reply);

	const shown = [...body.matchAll(/<code[^>]*>(.*?)<\/code>/g)].map(([, text]) => text);
	expect(shown).toEqual([secret, id, MCP]);
	for (const copy of ['Copy secret', 'Copy ID', 'Copy address']) expect(body).toContain(copy);
	// It has its address, so there's nothing left to add.
	expect(body).not.toContain(`${LIST}/apps/${id}`);
	for (const later of [await showNewAppPage(), await showList(), await showAppPage(id)]) {
		expect(later).not.toContain(secret);
	}
});

test('one added without an address links to where to add it', async () => {
	const reply = await addOnPage('Gemini', '');

	expect(await showNewAppPage(reply)).toContain(`href="${LIST}/apps/${reply.made!.id}"`);
});

test('mistakes show by their fields and keep what was typed', async () => {
	const typed = 'http://example.com/callback';
	const reply = await addOnPage(' ', typed);
	const problems = reply.data!.problems;

	const body = await showNewAppPage(reply.data);

	expect(addressIn(body)).toBe(typed);
	expect(body.match(/aria-invalid="true"/g)).toHaveLength(2);
	expect(body).toContain(problems.name);
	expect(body).toContain(problems.redirectUri);
	expect(allApps()).toEqual([]);
});

test.each(['x'.repeat(51), 'Two\nlines'])('%j is refused as a name', async (name) => {
	const reply = await addOnPage(name, CALLBACK);

	expect(reply.data!.problems.name).toEqual(expect.any(String));
	expect(allApps()).toEqual([]);
});

test('without ORIGIN, the page says connecting apps is off and has no form', async () => {
	vi.stubEnv('ORIGIN', undefined);

	const body = await showNewAppPage();

	expect(body).toContain('Connecting apps is off');
	expect(body).not.toContain('<form');
});

test("an app's page has what to copy and its address, which can be changed", async () => {
	const { id } = added(ann, 'Gemini');

	const before = await showAppPage(id);
	expect(before).toContain(`>${id}<`);
	expect(before).toContain(`>${MCP}<`);
	expect(addressIn(before)).toBe(CALLBACK);

	const refused = (await saveAddress(id, 'http://example.com/')) as { data: { problem: string } };
	const mistaken = await showAppPage(id, refused.data);
	expect(mistaken).toContain(refused.data.problem);
	expect(addressIn(mistaken)).toBe('http://example.com/');

	const after = await showAppPage(id, await saveAddress(id, 'https://example.com/new'));
	expect(after).toContain('Saved. Now connect from Gemini.');
	expect(addressIn(after)).toBe('https://example.com/new');
});

test("someone else's app page isn't found", async () => {
	const { id } = added(ben, "Ben's app");

	await expect(showAppPage(id)).rejects.toMatchObject({ status: 404 });
});
