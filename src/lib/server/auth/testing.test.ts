import { expect, test } from 'vitest';
import { createTestDb } from '../db/testing.ts';
import { createKey } from '../keys/keys.ts';
import { addAccount, everyRow } from './testing.ts';

test('everyRow covers every table the migrations make', () => {
	const db = createTestDb();
	const tablesInDatabase = db.$client
		.prepare(
			`SELECT name FROM sqlite_master
			WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '__drizzle_migrations'`
		)
		.pluck()
		.all() as string[];

	expect(tablesInDatabase).toEqual(expect.arrayContaining(['keys', 'added_apps']));
	expect(Object.keys(everyRow(db)).sort()).toEqual(tablesInDatabase.sort());
});

test('everyRow returns the rows of each table', async () => {
	const db = createTestDb();
	const ann = await addAccount(db);
	createKey(db, { userId: ann.id, name: 'Laptop', scope: 'ironaut:read' });

	expect(everyRow(db)).toMatchObject({
		users: [ann],
		keys: [{ userId: ann.id, name: 'Laptop' }],
		added_apps: []
	});
});
