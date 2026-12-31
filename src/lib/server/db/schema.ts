import { sql } from 'drizzle-orm';
import { check, integer, sqliteTable } from 'drizzle-orm/sqlite-core';

/** This copy of Ironaut. It has one row, added the first time the app starts. */
export const installation = sqliteTable(
	'installation',
	{
		id: integer('id').primaryKey(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
	},
	(table) => [check('installation_has_one_row', sql`${table.id} = 1`)]
);
