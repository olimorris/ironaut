import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { openDatabase, type Db } from './index.ts';
import { recordInstallation } from './installation.ts';
import { installation } from './schema.ts';
import { createTestDb } from './testing.ts';

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'ironaut-'));
});

afterEach(() => {
	rmSync(dir, { recursive: true });
});

describe('the test database', () => {
	let fromBeforeEach: Db;

	beforeEach(() => {
		fromBeforeEach = createTestDb();
	});

	// Both add the same row, which fails if they share a database.
	test.each(['one test', 'another test'])('is new and migrated in %s', () => {
		const row = { id: 1, createdAt: new Date(0) };

		fromBeforeEach.insert(installation).values(row).run();

		expect(fromBeforeEach.select().from(installation).all()).toEqual([row]);
		expect(createTestDb().select().from(installation).all()).toEqual([]);
	});

	let fromLastTest: Db;

	test('is open during a test', () => {
		fromLastTest = createTestDb();

		expect(fromLastTest.$client.open).toBe(true);
	});

	test('is closed after it', () => {
		expect(fromLastTest.$client.open).toBe(false);
	});
});

test('the installation keeps the time it first started', () => {
	const path = join(dir, 'test.db');
	const first = openDatabase(path);
	recordInstallation(first);
	const saved = first.select().from(installation).all();
	first.$client.close();

	const second = openDatabase(path);
	recordInstallation(second);
	const reopened = second.select().from(installation).all();
	second.$client.close();

	expect(saved).toHaveLength(1);
	expect(reopened).toEqual(saved);
});

describe('opening the database', () => {
	/** Writes a migrations folder holding the given SQL, one migration each. */
	function writeMigrations(...migrations: string[]) {
		mkdirSync(join(dir, 'meta'), { recursive: true });
		const entries = migrations.map((sql, idx) => {
			writeFileSync(join(dir, `${idx}.sql`), sql);
			return { idx, version: '6', when: idx + 1, tag: String(idx), breakpoints: true };
		});
		writeFileSync(join(dir, 'meta/_journal.json'), JSON.stringify({ entries }));
	}

	const statements = (...sql: string[]) => sql.join('\n--> statement-breakpoint\n');

	const createLinkedTables = statements(
		'CREATE TABLE parent (id integer PRIMARY KEY)',
		'CREATE TABLE child (parent_id integer REFERENCES parent(id) ON DELETE CASCADE)'
	);

	test.each([undefined, ''])('fails when the path is %j', (path) => {
		expect(() => openDatabase(path)).toThrow('DATABASE_PATH');
	});

	test('fails when a migration fails', () => {
		writeMigrations('INSERT INTO missing VALUES (1)');

		expect(() => openDatabase(join(dir, 'test.db'), dir)).toThrow('no such table: missing');
	});

	test("fails when a migration leaves a row pointing at one that's gone", () => {
		const path = join(dir, 'test.db');
		writeMigrations(createLinkedTables);
		const before = openDatabase(path, dir).$client;
		before.exec('INSERT INTO parent VALUES (1); INSERT INTO child VALUES (1)');
		before.close();

		writeMigrations(createLinkedTables, 'DELETE FROM parent');

		expect(() => openDatabase(path, dir)).toThrow("links to rows that don't exist: 1");
	});

	test('foreign keys are enforced once it is open', () => {
		writeMigrations(createLinkedTables);
		const { $client } = openDatabase(join(dir, 'test.db'), dir);

		expect(() => $client.exec('INSERT INTO child VALUES (1)')).toThrow('FOREIGN KEY');
		$client.close();
	});

	test('a migration that rebuilds a table keeps the rows pointing at it', () => {
		const path = join(dir, 'test.db');
		writeMigrations(createLinkedTables);
		const before = openDatabase(path, dir).$client;
		before.exec('INSERT INTO parent VALUES (1); INSERT INTO child VALUES (1)');
		before.close();

		writeMigrations(
			createLinkedTables,
			statements(
				'CREATE TABLE new_parent (id integer PRIMARY KEY, name text)',
				'INSERT INTO new_parent (id) SELECT id FROM parent',
				'DROP TABLE parent',
				'ALTER TABLE new_parent RENAME TO parent'
			)
		);
		const after = openDatabase(path, dir).$client;
		const children = after.prepare('SELECT parent_id FROM child').all();
		after.close();

		expect(children).toEqual([{ parent_id: 1 }]);
	});
});
