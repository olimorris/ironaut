import { spawnSync } from 'node:child_process';
import {
	copyFileSync,
	cpSync,
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { openDatabase, type Db } from '../db/index.ts';
import { connections, keys, sessions } from '../db/schema.ts';
import { createKey } from '../keys/keys.ts';
import { startConnection } from '../oauth/connections.ts';
import { findUser } from './accounts.ts';
import { verifyPassword } from './passwords.ts';
import { checkPassword } from './sign-in.ts';
import { addAccount, Device, everyRow, PASSWORD, signedInDevice } from './testing.ts';

// Each test starts Node again, which can be slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

const SCRIPTS = join(import.meta.dirname, '../../../../scripts');
const RESET_PASSWORD = join(SCRIPTS, 'reset-password.ts');
const TURN_OFF_2FA = join(SCRIPTS, 'turn-off-2fa.ts');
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
	run(process.execPath, [RESET_PASSWORD, login], `${password}\n`, databasePath);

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
const resetInTerminal = (first: string, second: string, databasePath?: string) =>
	run(
		'python3',
		['-c', TYPE_IN_TERMINAL, process.execPath, RESET_PASSWORD, first, second],
		undefined,
		databasePath
	);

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

	const { status, stderr } = run(process.execPath, [RESET_PASSWORD, 'ann', NEW_PASSWORD], '');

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

test('a missing DATABASE_PATH gives an error', () => {
	const { status, stderr } = reset('ann', NEW_PASSWORD, '');

	expect(status).toBe(1);
	expect(stderr).toContain('DATABASE_PATH is not set.');
});

test('works on a database whose app was killed during a write', async () => {
	await addAccount(db, 'Ann');
	const killedPath = join(dir, 'killed.db');
	const { $client } = db;
	// With so small a cache, SQLite writes to the file before the transaction ends.
	$client.pragma('cache_size = 1');
	$client.exec('BEGIN; CREATE TABLE unfinished (text)');
	const insert = $client.prepare('INSERT INTO unfinished VALUES (?)');
	for (let i = 0; i < 2000; i++) insert.run('x'.repeat(500));
	copyFileSync(path, killedPath);
	copyFileSync(`${path}-journal`, `${killedPath}-journal`);
	$client.exec('ROLLBACK');
	expect(() =>
		new Database(killedPath, { readonly: true }).prepare('SELECT * FROM users').all()
	).toThrow('readonly');

	expect(reset('ann', NEW_PASSWORD, killedPath)).toMatchObject({ status: 0, stderr: '' });
});

describe('in a terminal', () => {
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

describe('on a database from an older version', () => {
	let oldPath: string;
	let backups: string;

	beforeEach(() => {
		oldPath = join(dir, 'old.db');
		backups = join(dir, 'backups');
	});

	/** Makes a database that has had only the migrations from before the named one. */
	function createOldDatabase(firstPendingMigration: string) {
		const migrations = join(dir, 'migrations');
		cpSync('drizzle', migrations, { recursive: true });
		const journalPath = join(migrations, 'meta/_journal.json');
		const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { tag: string }[] };
		const position = journal.entries.findIndex(({ tag }) => tag === firstPendingMigration);
		expect(position).toBeGreaterThan(0);
		const entries = journal.entries.slice(0, position);
		writeFileSync(journalPath, JSON.stringify({ ...journal, entries }));
		return openDatabase(oldPath, migrations).$client;
	}

	function createDatabaseWithoutWeightUnit() {
		const client = createOldDatabase('0006_weight_unit');
		client.exec(`INSERT INTO users (username, username_key, email, role, password_hash, created_at)
			VALUES ('Ann', 'ann', 'ann@example.com', 'admin', 'made-up', 0)`);
		client.close();
	}

	/** Every table and index as SQL, and the rows of every table. */
	function contentsOf(databasePath: string) {
		const client = new Database(databasePath, { readonly: true });
		const schema = client
			.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY type, name')
			.all() as {
			type: string;
			name: string;
		}[];
		const rows = schema
			.filter(({ type }) => type === 'table')
			.map(({ name }) => client.prepare(`SELECT * FROM "${name}"`).all());
		client.close();
		return { schema, rows };
	}

	/** Checks that a command is refused with the message, and doesn't touch the old database. */
	function expectRefusal(runCommand: () => ReturnType<typeof run>, message: string) {
		const before = readFileSync(oldPath);

		const { status, stdout, stderr } = runCommand();

		expect(status).toBe(1);
		// A terminal shows both together.
		expect(stdout + stderr).toContain(message);
		expect(readFileSync(oldPath).equals(before)).toBe(true);
		expect(existsSync(backups)).toBe(false);
	}

	const commands = [
		['reset-password.ts', RESET_PASSWORD],
		['turn-off-2fa.ts', TURN_OFF_2FA]
	];
	const runOnOldDatabase = (script: string, login: string) =>
		run(process.execPath, [script, login], `${NEW_PASSWORD}\n`, oldPath);

	test.each(commands)('%s refuses an unknown account and upgrades nothing', (_, script) => {
		createDatabaseWithoutWeightUnit();

		expectRefusal(
			() => runOnOldDatabase(script, 'nobody'),
			`There's no account with the email or username "nobody".`
		);
	});

	test.each(commands)('%s finds no account from before there were any', (_, script) => {
		createOldDatabase('0001_accounts').close();

		expectRefusal(
			() => runOnOldDatabase(script, 'ann'),
			`There's no account with the email or username "ann".`
		);
	});

	test.each([
		['too short', 'too short\n', 'Use at least 15 characters.'],
		['too long', `${'a'.repeat(1001)}\n`, 'Use at most 1000 characters.'],
		['missing', '', 'No password was given.']
	])('a password that is %s is refused and upgrades nothing', (_, input, message) => {
		createDatabaseWithoutWeightUnit();

		const resetWithInput = () => run(process.execPath, [RESET_PASSWORD, 'ann'], input, oldPath);

		expectRefusal(resetWithInput, message);
		expectRefusal(resetWithInput, "The password hasn't changed.");
	});

	test("two passwords that don't match in a terminal upgrade nothing", () => {
		createDatabaseWithoutWeightUnit();

		expectRefusal(
			() => resetInTerminal(NEW_PASSWORD, `${NEW_PASSWORD}x`, oldPath),
			"Those don't match. The password hasn't changed."
		);
	});

	describe.each(['ANN', 'Ann@Example.com'])('given %s', (login) => {
		test.each(commands)('%s backs up and upgrades the database', async (_, script) => {
			createDatabaseWithoutWeightUnit();
			const before = contentsOf(oldPath);

			const { status, stdout, stderr } = runOnOldDatabase(script, login);

			expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
			const isReset = script === RESET_PASSWORD;
			expect(stdout).toContain(isReset ? 'Ann has a new password' : '2FA was already off for Ann.');

			const saved = readdirSync(backups);
			expect(saved).toEqual([expect.stringMatching(/^pre-upgrade-.*\.db$/)]);
			expect(contentsOf(join(backups, saved[0]))).toEqual(before);
			expect(contentsOf(oldPath).schema).toEqual(contentsOf(path).schema);

			const upgraded = openDatabase(oldPath);
			const passwordHash = findUser(upgraded, 'ann')?.passwordHash;
			upgraded.$client.close();
			if (isReset) {
				expect(await verifyPassword(NEW_PASSWORD, passwordHash)).toBe(true);
			} else {
				expect(passwordHash).toBe('made-up');
			}
		});
	});
});
