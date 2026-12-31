import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { openDatabase, type Db } from '../db/index.ts';
import { connections, keys, sessions } from '../db/schema.ts';
import { createKey } from '../keys/keys.ts';
import { startConnection } from '../oauth/connections.ts';
import { checkPassword } from './sign-in.ts';
import { addAccount, Device, everyRow, PASSWORD, signedInDevice } from './testing.ts';

// Each test starts Node again, which can be slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

const SCRIPT = join(import.meta.dirname, '../../../../scripts/reset-password.ts');
const NEW_PASSWORD = 'a new password, with spaces ';

let dir: string;
let path: string;
let db: Db;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'ironaut-'));
	path = join(dir, 'test.db');
	db = openDatabase(path);
});

afterEach(() => {
	db.$client.close();
	rmSync(dir, { recursive: true });
});

/** Runs a program from another folder, as someone might, and with only what it needs to be told. */
function run(program: string, args: string[], input: string | undefined, databasePath = path) {
	return spawnSync(program, args, {
		cwd: dir,
		env: { PATH: process.env.PATH, DATABASE_PATH: databasePath },
		input,
		encoding: 'utf8'
	});
}

const reset = (login: string, password: string, databasePath?: string) =>
	run(process.execPath, [SCRIPT, login], `${password}\n`, databasePath);

const check = (device: Device, login: string, password: string) =>
	checkPassword(db, device.event('/sign-in'), login, password);

/** Signs Ann and Ben in, then has someone guess at Ann's account until everyone has to wait. */
async function signInThenGuess() {
	const ann = await addAccount(db, 'Ann');
	const ben = await addAccount(db, 'Ben');
	const device = signedInDevice(db, ann);
	signedInDevice(db, ben);
	for (const login of ['ann', 'ann@example.com']) {
		for (let i = 0; i < 5; i++) {
			await check(new Device(`192.0.2.${i}`), login, 'wrong');
			await check(device, login, 'wrong');
		}
	}
	return { ann, ben, device };
}

test.each(['ANN', 'ann@example.com'])('resets the password of %s', async (login) => {
	const { ann, ben, device } = await signInThenGuess();
	expect(await check(new Device(), 'ann', PASSWORD)).toHaveProperty('wait');
	expect(await check(device, 'ann', PASSWORD)).toHaveProperty('wait');

	const { status, stdout } = reset(login, NEW_PASSWORD);

	expect(status).toBe(0);
	expect(stdout).toContain('Ann has a new password');
	expect(stdout).not.toContain(NEW_PASSWORD);
	expect(db.select({ userId: sessions.userId }).from(sessions).all()).toEqual([{ userId: ben.id }]);
	expect(await check(new Device(), 'ann', PASSWORD)).toEqual({ wrong: true });
	expect(await check(new Device(), 'ann', NEW_PASSWORD)).toMatchObject({ user: { id: ann.id } });
	expect(await check(new Device(), 'ann@example.com', NEW_PASSWORD)).toHaveProperty('user');
	expect(await check(device, 'ann', NEW_PASSWORD)).toHaveProperty('user');
	expect(await check(new Device(), 'ben', PASSWORD)).toHaveProperty('user');
});

test("ends the person's keys and connections, and nobody else's", async () => {
	const ann = await addAccount(db, 'Ann');
	const ben = await addAccount(db, 'Ben');
	for (const { id: userId } of [ann, ann, ben]) {
		createKey(db, { userId, name: 'Laptop', scope: 'ironaut:read' });
		startConnection(db, { userId, appId: 'app', appName: 'Claude', scope: 'ironaut:read' });
	}

	expect(reset('ann', NEW_PASSWORD).status).toBe(0);

	expect(db.select().from(keys).all()).toMatchObject([{ userId: ben.id }]);
	expect(db.select().from(connections).all()).toMatchObject([{ userId: ben.id }]);
});

test.each([
	['an unknown account', 'nobody', NEW_PASSWORD, 'nobody'],
	['a short password', 'ann', 'too short', 'at least 15 characters'],
	['a long password', 'ann', 'a'.repeat(1001), 'at most 1000 characters']
])('%s gives an error and changes nothing', async (_, login, password, message) => {
	await signInThenGuess();
	const before = everyRow(db);

	const { status, stderr } = reset(login, password);

	expect(status).toBe(1);
	expect(stderr).toContain(message);
	expect(everyRow(db)).toEqual(before);
});

test('a password given as an argument is refused', async () => {
	await signInThenGuess();
	const before = everyRow(db);

	const { status, stderr } = run(process.execPath, [SCRIPT, 'ann', NEW_PASSWORD], '');

	expect(status).toBe(1);
	expect(stderr).toContain('Usage: node scripts/reset-password.ts <email or username>');
	expect(everyRow(db)).toEqual(before);
});

test("a database path that doesn't exist gives an error and creates nothing", () => {
	const missing = join(dir, 'missing.db');

	const { status, stderr } = reset('ann', NEW_PASSWORD, missing);

	expect(status).toBe(1);
	expect(stderr).toContain(`There's no database at ${missing}.`);
	expect(existsSync(missing)).toBe(false);
});

describe('in a terminal', () => {
	/** Runs the command in a new terminal and types each answer once it's asked for. */
	const TYPE_IN_TERMINAL = `
import os, pty, sys
node, script, *answers = sys.argv[1:]
pid, terminal = pty.fork()
if pid == 0:
    os.execv(node, [node, script, 'ann'])
shown = b''
def read_until(text):
    global shown
    while text is None or text not in shown:
        try:
            chunk = os.read(terminal, 1024)
        except OSError:
            return
        if not chunk:
            return
        shown += chunk
for question, answer in zip([b'characters): ', b'again: '], answers):
    read_until(question)
    os.write(terminal, answer.encode() + b'\\r')
read_until(None)
sys.stdout.buffer.write(shown)
sys.exit(os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]))
`;
	const resetInTerminal = (first: string, second: string) =>
		run('python3', ['-c', TYPE_IN_TERMINAL, process.execPath, SCRIPT, first, second], undefined);

	test("asks twice and doesn't show what's typed", async () => {
		await addAccount(db, 'Ann');

		const { status, stdout } = resetInTerminal(NEW_PASSWORD, NEW_PASSWORD);

		expect(stdout).toContain('New password for Ann');
		expect(stdout).toContain('The same password again');
		expect(stdout).not.toContain(NEW_PASSWORD.trim());
		expect(status).toBe(0);
		expect(await check(new Device(), 'ann', NEW_PASSWORD)).toHaveProperty('user');
	});

	test("two that don't match change nothing", async () => {
		await addAccount(db, 'Ann');
		const before = everyRow(db);

		const { status, stdout } = resetInTerminal(NEW_PASSWORD, `${NEW_PASSWORD}x`);

		expect(status).toBe(1);
		expect(stdout).toContain("Those don't match.");
		expect(everyRow(db)).toEqual(before);
	});
});
