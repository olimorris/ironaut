import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';

/**
 * Runs the app as it's installed. The cross-site check depends on how the app is built, and
 * SvelteKit runs its own before our code, so tests of the hook alone can't show that this works.
 */

const CLAUDE = 'https://claude.ai/oauth/mcp-oauth-client-metadata';
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const PASSWORD = 'correct horse battery';
const READ_AND_PROPOSE = 'ironaut:read ironaut:propose';

let folder: string;
let server: ChildProcess;
let origin: string;
let output = '';

/** What Claude publishes about itself. */
const documents = {
	[CLAUDE]: {
		client_id: CLAUDE,
		client_name: 'Claude',
		client_uri: 'https://claude.ai',
		redirect_uris: [CALLBACK],
		grant_types: [
			'authorization_code',
			'refresh_token',
			'urn:ietf:params:oauth:grant-type:jwt-bearer'
		],
		response_types: ['code'],
		token_endpoint_auth_method: 'none'
	}
};

/** Stands in for claude.ai, and stops the app if it tries to reach anything else. */
const standIn = `
const documents = ${JSON.stringify(documents)};
globalThis.fetch = async (address) => {
	console.log('Fetched ' + address);
	if (!Object.hasOwn(documents, String(address))) process.exit(1);
	return Response.json(documents[String(address)]);
};`;

beforeAll(async () => {
	// A copy, so that this leaves the repo's own build alone.
	folder = mkdtempSync(join(tmpdir(), 'ironaut-'));
	for (const name of ['src', 'static', 'drizzle', 'package.json', 'tsconfig.json']) {
		cpSync(name, join(folder, name), { recursive: true });
	}
	cpSync('vite.config.ts', join(folder, 'vite.config.ts'));
	symlinkSync(resolve('node_modules'), join(folder, 'node_modules'));
	mkdirSync(join(folder, 'backups'));
	writeFileSync(join(folder, 'stand-in.mjs'), standIn);

	const env = { ...process.env, NODE_ENV: 'production', VITEST: undefined };
	const vite = resolve('node_modules/vite/bin/vite.js');
	const built = spawnSync(process.execPath, [vite, 'build'], { cwd: folder, env });
	if (built.status !== 0) throw new Error(`The build failed: ${built.stderr}`);

	const port = await freePort();
	origin = `http://localhost:${port}`;
	server = spawn(process.execPath, ['--import', './stand-in.mjs', 'build'], {
		cwd: folder,
		env: {
			...env,
			PORT: String(port),
			ORIGIN: origin,
			DATABASE_PATH: join(folder, 'test.db'),
			BACKUPS_PATH: join(folder, 'backups')
		}
	});
	server.stdout!.on('data', (data) => (output += data));
	server.stderr!.on('data', (data) => (output += data));
	await vi.waitFor(() => expect(output).toContain('Listening on'), { timeout: 20_000 });

	const code = /^ {4}([0-9A-Z-]+)$/m.exec(output)![1];
	const account = { code, username: 'Ann', email: '', password: PASSWORD };
	expect((await post('/setup', account, fromPage())).status).toBe(303);
}, 120_000);

afterAll(() => {
	server?.kill();
	rmSync(folder, { recursive: true, force: true });
});

function freePort() {
	return new Promise<number>((found) => {
		const probe = createServer().listen(0, () => {
			const { port } = probe.address() as AddressInfo;
			probe.close(() => found(port));
		});
	});
}

const cookies = new Map<string, string>();
const cookieHeader = () => [...cookies].map((pair) => pair.join('=')).join('; ');
/** The headers a browser sends with a form on one of the app's own pages. */
const fromPage = () => ({ origin, accept: 'text/html' });

/** Sends a form. Node's `fetch` adds no `Origin`, just as an app's server doesn't. */
async function post(path: string, form: Record<string, string>, headers = {}) {
	const reply = await fetch(origin + path, {
		method: 'POST',
		body: new URLSearchParams(form),
		redirect: 'manual',
		headers: { cookie: cookieHeader(), ...headers }
	});
	for (const cookie of reply.headers.getSetCookie()) {
		const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
		cookies.set(name, value);
	}
	return reply;
}

const madeUp = { grant_type: 'refresh_token', refresh_token: 'made-up', client_id: CLAUDE };

test('a token request with no Origin header is answered, and so is a revocation', async () => {
	const token = await post('/oauth/token', madeUp);
	expect(token.status).toBe(400);
	expect(await token.json()).toMatchObject({ error: 'invalid_grant' });

	expect((await post('/oauth/revoke', { token: 'made-up', client_id: CLAUDE })).status).toBe(200);
});

test.each(['/sign-in?/password', '/setup', '/oauth/authorize?/allow', '/oauth/token/more', '/mcp'])(
	'a form sent to %s from another site, or from nowhere, is refused',
	async (path) => {
		expect((await post(path, {})).status).toBe(403);
		expect((await post(path, {}, { origin: 'https://evil.example' })).status).toBe(403);
	}
);

/** Opens a page as the person who's signed in. */
const see = (path: string) => fetch(origin + path, { headers: { cookie: cookieHeader() } });

async function listTools(token: string) {
	const reply = await fetch(`${origin}/mcp`, {
		method: 'POST',
		headers: {
			authorization: `Bearer ${token}`,
			'content-type': 'application/json',
			accept: 'application/json, text/event-stream',
			'mcp-protocol-version': '2025-11-25'
		},
		body: JSON.stringify({
			jsonrpc: '2.0',
			id: 1,
			method: 'tools/list',
			params: {}
		})
	});
	return reply.text();
}

test('Claude can connect, use /mcp, be listed and be disconnected', async () => {
	const verifier = 'v'.repeat(43);
	const query = new URLSearchParams({
		client_id: CLAUDE,
		redirect_uri: CALLBACK,
		response_type: 'code',
		code_challenge: createHash('sha256').update(verifier).digest('base64url'),
		code_challenge_method: 'S256',
		scope: READ_AND_PROPOSE,
		state: 'the-state',
		resource: `${origin}/mcp`
	});
	const page = await see(`/oauth/authorize?${query}`);
	expect(page.headers.get('x-frame-options')).toBe('DENY');
	const action = /action="(\?\/allow[^"]+)"/.exec(await page.text())![1].replaceAll('&amp;', '&');

	const mistaken = await post(`/oauth/authorize${action}`, { password: 'wrong' }, fromPage());
	expect(mistaken.status).toBe(400);
	const again = await mistaken.text();
	expect(again).toContain("That isn't your password.");
	expect(again).toContain(`action="${action.replaceAll('&', '&amp;')}"`);

	const answer = { password: PASSWORD, scope: READ_AND_PROPOSE };
	const allowed = await post(`/oauth/authorize${action}`, answer, fromPage());
	const back = new URL(allowed.headers.get('location')!);
	expect(back.origin + back.pathname).toBe(CALLBACK);

	const reply = await post('/oauth/token', {
		grant_type: 'authorization_code',
		code: back.searchParams.get('code')!,
		client_id: CLAUDE,
		redirect_uri: CALLBACK,
		code_verifier: verifier,
		resource: `${origin}/mcp`
	});
	const { access_token } = await reply.json();
	const toolList = await listTools(access_token);
	for (const name of ['get_schema', 'get_setup', 'search_exercises', 'read_history']) {
		expect(toolList).toContain(`"name":"${name}"`);
	}
	expect(output).not.toContain(access_token);

	const list = await (await see('/settings/connections')).text();
	expect(list).toContain(`${origin}/mcp`);
	expect(list).toContain('aria-label="Disconnect Claude, added ');
	expect(list).toContain('Read and propose');

	// The ID is in the page's data, for the panel that asks first.
	const [id] = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/.exec(list)!;
	const ended = await post('/settings/connections?/disconnect', { id }, fromPage());
	expect(ended.status).toBe(200);
	expect(await listTools(access_token)).toContain('invalid_token');
});

test('an app off the list is refused, told who can connect, and never fetched', async () => {
	const query = new URLSearchParams({
		client_id: 'https://other.example/oauth/client.json',
		redirect_uri: 'https://other.example/callback',
		response_type: 'code'
	});

	const reply = await see(`/oauth/authorize?${query}`);

	expect(reply.status).toBe(400);
	// The page writes its apostrophes as they are or as entities.
	expect((await reply.text()).replaceAll('&#39;', "'")).toContain(
		"Only Claude's web, desktop and phone apps can connect."
	);
	expect(output).not.toContain('Fetched https://other.example');
});
