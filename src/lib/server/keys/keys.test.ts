import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import type { User } from '../auth/accounts.ts';
import { setPassword } from '../auth/reset.ts';
import { addAccount } from '../auth/testing.ts';
import type { Db } from '../db/index.ts';
import { keys, users } from '../db/schema.ts';
import { createTestDb } from '../db/testing.ts';
import { createCustomExercise } from '../exercises/index.ts';
import { PROPOSE, READ } from '../oauth/scopes.ts';
import { appFetch, ORIGIN } from '../oauth/testing.ts';
import { createKey, listKeys, revokeOwnKey } from './keys.ts';

/** Keys as an agent uses them: over HTTP, through the hook. */

let db: Db;
let ann: User;
let ben: User;
let logs: ReturnType<typeof vi.spyOn>[];

vi.mock('$app/env', () => ({ dev: false, building: false }));
vi.mock(import('../db/index.ts'), async (original) => ({ ...(await original()), getDb: () => db }));
// No real tool needs `ironaut:propose` yet, or fails with an error that quotes what it was sent.
vi.mock(import('../mcp/tools.ts'), async (original) => {
	const { defineTool, READS_ONLY } = await import('../mcp/define-tool.ts');
	const needsPropose = defineTool({
		name: 'needs_propose',
		title: 'Needs propose',
		description: 'Says whose key it was called with',
		requiredScopes: ['ironaut:read', 'ironaut:propose'],
		annotations: READS_ONLY,
		input: z.strictObject({}),
		output: z.object({ userId: z.number() }),
		run: (_db, userId) => ({ userId })
	});
	const failsQuotingInput = defineTool({
		name: 'fails_quoting_input',
		title: 'Fails quoting input',
		description: 'Throws an error with what it was sent',
		requiredScopes: ['ironaut:read'],
		annotations: READS_ONLY,
		input: z.strictObject({ text: z.string() }),
		output: z.object({}),
		run: (_db, _userId, { text }) => {
			throw new Error(`Can't use ${text}`);
		}
	});
	return { tools: [...(await original()).tools, needsPropose, failsQuotingInput] };
});

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T12:00:00Z') });
	vi.stubEnv('ORIGIN', ORIGIN);
	db = createTestDb();
	ann = await addAccount(db, 'Ann');
	ben = await addAccount(db, 'Ben');
	logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
		vi.spyOn(console, level).mockImplementation(() => {})
	);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

const makeKey = (user = ann, scope = READ) =>
	createKey(db, { userId: user.id, name: 'Laptop', scope });

const toolCall = (name: string, args: object = {}) =>
	JSON.stringify({
		jsonrpc: '2.0',
		id: 1,
		method: 'tools/call',
		params: { name, arguments: args }
	});

const send = (token: string, body = toolCall('get_schema'), protocolVersion = '2025-11-25') =>
	appFetch(`${ORIGIN}/mcp`, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			accept: 'application/json, text/event-stream',
			'mcp-protocol-version': protocolVersion,
			authorization: `Bearer ${token}`
		},
		body
	});

const statusFor = async (token: string) => (await send(token)).status;

describe.each([
	['set', ORIGIN],
	['unset', undefined]
])('with ORIGIN %s', (_, origin) => {
	beforeEach(() => {
		vi.stubEnv('ORIGIN', origin);
	});

	test("an MCP client with a key sees its owner's data and nobody else's", async () => {
		const addExercise = (user: User, name: string) =>
			createCustomExercise(db, user.id, {
				name,
				equipment: 'machine',
				mainMuscles: ['quads'],
				secondaryMuscles: [],
				requestId: name
			});
		addExercise(ann, 'Sledge pull');
		addExercise(ben, 'Sledge push');
		const client = new Client({ name: 'test', version: '1' });
		await client.connect(
			new StreamableHTTPClientTransport(new URL(`${ORIGIN}/mcp`), {
				requestInit: { headers: { authorization: `Bearer ${makeKey().token}` } },
				fetch: appFetch
			})
		);

		const { structuredContent } = await client.callTool({
			name: 'search_exercises',
			arguments: { query: 'sledge' }
		});

		expect(structuredContent).toMatchObject({ exercises: [{ name: 'Sledge pull' }] });
	});

	test('a revoked key is refused from its next request, and so is a made-up one', async () => {
		const { id, token } = makeKey();
		const kept = makeKey();
		expect(await statusFor(token)).toBe(200);

		revokeOwnKey(db, ann.id, id);

		expect(await statusFor(token)).toBe(401);
		expect(await statusFor(`ironaut_${'a'.repeat(43)}`)).toBe(401);
		expect(await statusFor(kept.token)).toBe(200);
	});

	test('a read-only key is refused where propose is needed, and a read and propose key is not', async () => {
		const refused = await send(makeKey().token, toolCall('needs_propose'));
		expect(refused.status).toBe(403);
		expect(refused.headers.get('www-authenticate')).toContain('insufficient_scope');

		const proposingKey = makeKey(ann, `${READ} ${PROPOSE}`);
		const allowed = await send(proposingKey.token, toolCall('needs_propose'));
		expect(allowed.status).toBe(200);
		expect(await allowed.text()).toContain(`"structuredContent":{"userId":${ann.id}}`);
	});

	test('a key without the read scope is refused', async () => {
		expect(await statusFor(makeKey(ann, 'other').token)).toBe(403);
	});
});

test('a key opens no page or API route', async () => {
	const headers = { authorization: `Bearer ${makeKey().token}` };

	await expect(appFetch(`${ORIGIN}/`, { headers })).rejects.toMatchObject({ location: '/sign-in' });
	expect((await appFetch(`${ORIGIN}/api/v1/setups/current`, { headers })).status).toBe(401);
});

test('when a key was last used is kept to the minute', async () => {
	const { token } = makeKey();
	const lastUsed = () => listKeys(db, ann.id)[0].lastUsedAt;
	expect(lastUsed()).toBeNull();

	await send(token);
	const firstUse = new Date();
	expect(lastUsed()).toEqual(firstUse);

	vi.setSystemTime(firstUse.getTime() + 59_000);
	await send(token);
	expect(lastUsed()).toEqual(firstUse);

	vi.setSystemTime(firstUse.getTime() + 60_000);
	await send(token);
	expect(lastUsed()).toEqual(new Date());
});

test('the database has only the hash, and the logs never have the key', async () => {
	const { id, token } = makeKey();
	expect(JSON.stringify(db.select().from(keys).all())).not.toContain(token);

	await send(token);
	// These fail, with the key where someone might put it by mistake.
	await send(token, token);
	await send(token, JSON.stringify({ [token]: token }));
	// The library quotes this header in its error.
	await send(token, undefined, token);
	await send(token, toolCall('fails_quoting_input', { text: token }));
	revokeOwnKey(db, ann.id, id);
	await send(token);

	const logged = logs
		.flatMap((log) => log.mock.calls.flat())
		.map((value) => (value instanceof Error ? value.stack : String(value)))
		.join('\n');
	expect(logged).toContain("Can't use [key]");
	expect(logged).toMatch(/request to .mcp failed: .*\[key\]/);
	expect(logged).not.toMatch(/ironaut_[\w-]/);
});

test("a new password isn't set if the keys can't be revoked", async () => {
	makeKey();
	db.run(sql`CREATE TRIGGER broken BEFORE DELETE ON keys
		BEGIN SELECT RAISE(ABORT, 'broken'); END`);

	await expect(setPassword(db, ann, 'a new password, with spaces')).rejects.toThrow();

	expect(db.select().from(users).all()).toEqual([ann, ben]);
	expect(db.select().from(keys).all()).toHaveLength(1);
});
