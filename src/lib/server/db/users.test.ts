import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { openDatabase, type Db } from './index.ts';
import { recordInstallation } from './installation.ts';
import { installation, knownDevices, sessions, users } from './schema.ts';
import { createTestDb } from './testing.ts';

const now = new Date('2026-12-31T12:00:00Z');

/** Adds a person with a session and a known device, and returns their ID. */
function addPerson(db: Db, username: string) {
	const { id } = db
		.insert(users)
		.values({ username, usernameKey: username, role: 'member', passwordHash: 'made-up' })
		.returning()
		.get();
	db.insert(sessions)
		.values({ tokenHash: `session of ${username}`, userId: id, lastUsedAt: now })
		.run();
	db.insert(knownDevices)
		.values({ tokenHash: 'a shared device', userId: id, lastSignInAt: now })
		.run();
	return id;
}

const ownersOf = (db: Db, table: typeof sessions | typeof knownDevices) =>
	db
		.select({ userId: table.userId })
		.from(table)
		.all()
		.map(({ userId }) => userId);

test("deleting a person deletes their rows, and leaves another person's", () => {
	const db = createTestDb();
	const ann = addPerson(db, 'ann');
	const ben = addPerson(db, 'ben');

	db.delete(users).where(eq(users.id, ann)).run();

	expect(ownersOf(db, sessions)).toEqual([ben]);
	expect(ownersOf(db, knownDevices)).toEqual([ben]);
});

describe('the accounts migration', () => {
	let dir: string;

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'ironaut-'));
		vi.stubEnv('BACKUPS_PATH', join(dir, 'backups'));
		vi.spyOn(console, 'log').mockImplementation(() => {});
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		vi.restoreAllMocks();
		rmSync(dir, { recursive: true });
	});

	/** Copies the migrations from before accounts, and returns the folder they're in. */
	function migrationsBeforeAccounts() {
		const folder = join(dir, 'migrations');
		cpSync('drizzle', folder, { recursive: true });
		const journalPath = join(folder, 'meta', '_journal.json');
		const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as {
			entries: { tag: string }[];
		};
		const accounts = journal.entries.findIndex(({ tag }) => tag.endsWith('_accounts'));
		expect(accounts).toBeGreaterThan(0);
		const entries = journal.entries.slice(0, accounts);
		writeFileSync(journalPath, JSON.stringify({ ...journal, entries }));
		return folder;
	}

	test('works on a new database', () => {
		const db = openDatabase(join(dir, 'new.db'));

		const id = addPerson(db, 'ann');

		expect(ownersOf(db, sessions)).toEqual([id]);
		db.$client.close();
	});

	test('works on a database from before accounts, which is backed up first and keeps its data', () => {
		const path = join(dir, 'old.db');
		const before = openDatabase(path, migrationsBeforeAccounts());
		recordInstallation(before);
		const saved = before.select().from(installation).all();
		expect(() => addPerson(before, 'ann')).toThrow();
		before.$client.close();

		const after = openDatabase(path);
		const id = addPerson(after, 'ann');

		expect(readdirSync(join(dir, 'backups'))).toEqual([
			expect.stringMatching(/^pre-upgrade-.*\.db$/)
		]);
		expect(after.select().from(installation).all()).toEqual(saved);
		expect(ownersOf(after, sessions)).toEqual([id]);
		after.$client.close();
	});
});
