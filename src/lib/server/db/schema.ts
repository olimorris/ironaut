import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// These build new columns on each call, because a Drizzle column belongs to one table.

/** Data that belongs to one person, and is deleted with them. */
const userId = () =>
	integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' });

const createdAt = () =>
	integer('created_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date());

/** This copy of Ironaut. It has one row, added the first time the app starts. */
export const installation = sqliteTable(
	'installation',
	{
		id: integer('id').primaryKey(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
	},
	(table) => [check('installation_has_one_row', sql`${table.id} = 1`)]
);

/**
 * People with an account. Accounts are created in `src/lib/server/auth/accounts.ts`, which keeps
 * `usernameKey` and `email` in the form that sign-in looks up.
 */
export const users = sqliteTable(
	'users',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		/** As the person typed it. */
		username: text('username').notNull(),
		/** The username with case ignored, so that Ann and ann are the same account. */
		usernameKey: text('username_key').notNull().unique(),
		/** With case ignored, like `usernameKey`. */
		email: text('email').unique(),
		role: text('role', { enum: ['admin', 'member'] }).notNull(),
		/** Argon2id, with its parameters and salt. */
		passwordHash: text('password_hash').notNull(),
		createdAt: createdAt()
	},
	(table) => [check('users_role', sql`${table.role} in ('admin', 'member')`)]
);

/** Devices that are signed in. */
export const sessions = sqliteTable(
	'sessions',
	{
		/** The database never holds the token itself, so a copy of it can't be used to sign in. */
		tokenHash: text('token_hash').primaryKey(),
		userId: userId(),
		createdAt: createdAt(),
		lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' }).notNull()
	},
	(table) => [index('sessions_user').on(table.userId)]
);

/** Which accounts each device has signed in to. Kept after signing out. */
export const knownDevices = sqliteTable(
	'known_devices',
	{
		tokenHash: text('token_hash').notNull(),
		userId: userId(),
		lastSignInAt: integer('last_sign_in_at', { mode: 'timestamp_ms' }).notNull()
	},
	(table) => [primaryKey({ columns: [table.tokenHash, table.userId] })]
);

/** Wrong guesses at passwords, counted per account name, visitor address or known device. */
export const signInLimits = sqliteTable('sign_in_limits', {
	/** A hash, so that what people type into the sign-in form isn't kept. */
	key: text('key').primaryKey(),
	wrongGuesses: integer('wrong_guesses').notNull(),
	lastGuessAt: integer('last_guess_at', { mode: 'timestamp_ms' }).notNull(),
	/** No guess is checked before this time. Null when there's no wait. */
	waitUntil: integer('wait_until', { mode: 'timestamp_ms' })
});
