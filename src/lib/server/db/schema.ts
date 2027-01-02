import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
	check,
	foreignKey,
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	unique
} from 'drizzle-orm/sqlite-core';
import type { Weights } from '../../equipment/index.ts';
import type { EquipmentType, Muscle } from '../../exercises/exercise.ts';
import type { SetupExport } from '../../setup/export.ts';
import type { Setup } from '../../setup/schema.ts';
import { WEIGHT_UNITS } from '../../weight.ts';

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
		/** What they see and type weights in. Stored weights are always in kg. */
		weightUnit: text('weight_unit', { enum: WEIGHT_UNITS }).notNull().default('kg'),
		/**
		 * When the person last deleted all their workouts. What devices send from before then is refused.
		 * Null if they never have. Only `src/lib/server/history/` reads and writes it.
		 */
		workoutsClearedAt: integer('workouts_cleared_at', { mode: 'timestamp_ms' }),
		/**
		 * The sizes of plate they have, heaviest first, for all their barbells. Null if they haven't
		 * entered any, and the defaults apply. Only `src/lib/server/equipment/` reads and writes it.
		 */
		platesKg: text('plates_kg', { mode: 'json' }).$type<number[]>(),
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

/**
 * Each person's authenticator app. Someone has 2FA on only if `enabledAt` is set. Until then they've
 * started setting it up, and it changes nothing about how they sign in.
 */
export const authenticators = sqliteTable('authenticators', {
	userId: userId().primaryKey(),
	/** In base32, unencrypted, because the server needs it to check a code (ADR 0020). */
	key: text('key').notNull(),
	createdAt: createdAt(),
	enabledAt: integer('enabled_at', { mode: 'timestamp_ms' }),
	/** The 30-second period of the last code accepted. That code and older ones are refused. */
	lastPeriod: integer('last_period')
});

/** Unused recovery codes. Using one deletes it. */
export const recoveryCodes = sqliteTable(
	'recovery_codes',
	{
		userId: userId(),
		codeHash: text('code_hash').notNull()
	},
	(table) => [primaryKey({ columns: [table.userId, table.codeHash] })]
);

/** Devices that have given the right password and still have to give a code. */
export const pendingSignIns = sqliteTable(
	'pending_sign_ins',
	{
		tokenHash: text('token_hash').primaryKey(),
		userId: userId(),
		createdAt: createdAt()
	},
	(table) => [index('pending_sign_ins_user').on(table.userId)]
);

/** Apps a person has allowed to use their account, such as Claude. One for each approval. */
export const connections = sqliteTable(
	'connections',
	{
		/** Random, but not a secret: it opens nothing. */
		id: text('id')
			.primaryKey()
			.$defaultFn(() => randomUUID()),
		userId: userId(),
		/** The web address the app publishes its details at, or the ID in `addedApps`. */
		appId: text('app_id').notNull(),
		appName: text('app_name').notNull(),
		/** What it's allowed to do: OAuth scopes with spaces between them. */
		scope: text('scope').notNull(),
		createdAt: createdAt(),
		lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' }).notNull()
	},
	(table) => [index('connections_user').on(table.userId)]
);

/**
 * Apps a person has added for themselves, which connect with an ID and a secret. Only that person
 * can approve one (ADR 0041). Its connections have its ID as their app ID.
 */
export const addedApps = sqliteTable(
	'added_apps',
	{
		/** The client ID it's given. It's random, but not a secret. */
		id: text('id')
			.primaryKey()
			.$defaultFn(() => randomUUID()),
		userId: userId(),
		/** What the person called it. */
		name: text('name').notNull(),
		/** The one address it can be answered at. Null until the person has it from the app. */
		redirectUri: text('redirect_uri'),
		/** The secret is shown once and never stored, so a copy of the database can't use it. */
		secretHash: text('secret_hash').notNull(),
		createdAt: createdAt()
	},
	(table) => [index('added_apps_user').on(table.userId)]
);

/** The codes and tokens each connection has been given. They go when it does. */
export const connectionTokens = sqliteTable(
	'connection_tokens',
	{
		/** The database never holds the code or token itself, so a copy of it opens nothing. */
		tokenHash: text('token_hash').primaryKey(),
		connectionId: text('connection_id')
			.notNull()
			.references(() => connections.id, { onDelete: 'cascade' }),
		kind: text('kind', { enum: ['code', 'access', 'refresh'] }).notNull(),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		/** When a code or refresh token was used. It works once, and is kept to spot a second use. */
		usedAt: integer('used_at', { mode: 'timestamp_ms' }),
		/** What the OAuth library needs back, without the code or token. */
		details: text('details', { mode: 'json' }).$type<Record<string, unknown>>().notNull()
	},
	(table) => [
		index('connection_tokens_connection').on(table.connectionId),
		check('connection_tokens_kind', sql`${table.kind} in ('code', 'access', 'refresh')`)
	]
);

/** Keys a person has made for agents that can't sign in, such as Claude Code. Each opens `/mcp`. */
export const keys = sqliteTable(
	'keys',
	{
		/** Random, but not a secret: it opens nothing. */
		id: text('id')
			.primaryKey()
			.$defaultFn(() => randomUUID()),
		userId: userId(),
		/** What the person called it. */
		name: text('name').notNull(),
		/** The key itself is shown once and never stored, so a copy of the database opens nothing. */
		tokenHash: text('token_hash').notNull().unique(),
		/** What it's allowed to do, in the same form as a connection's. */
		scope: text('scope').notNull(),
		createdAt: createdAt(),
		/** Null until it's used. */
		lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' })
	},
	(table) => [index('keys_user').on(table.userId)]
);

/** Wrong guesses at passwords and codes, counted per account, visitor address or known device. */
export const signInLimits = sqliteTable('sign_in_limits', {
	/** A hash, so that what people type into the sign-in form isn't kept. */
	key: text('key').primaryKey(),
	wrongGuesses: integer('wrong_guesses').notNull(),
	lastGuessAt: integer('last_guess_at', { mode: 'timestamp_ms' }).notNull(),
	/** No guess is checked before this time. Null when there's no wait. */
	waitUntil: integer('wait_until', { mode: 'timestamp_ms' })
});

/**
 * Links that each let one person create an account. Kept once they stop working, so that the page
 * can say why. No row says who used one, so removing a person leaves nothing of theirs here.
 */
export const invites = sqliteTable('invites', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	/** The database never holds the token itself, so a copy of it can't be used to join. */
	tokenHash: text('token_hash').notNull().unique(),
	createdAt: createdAt(),
	expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
	usedAt: integer('used_at', { mode: 'timestamp_ms' }),
	cancelledAt: integer('cancelled_at', { mode: 'timestamp_ms' })
});

/** Exercises a person added. The built-in ones are in `src/lib/exercises/library.ts`. */
export const customExercises = sqliteTable(
	'custom_exercises',
	{
		/** Starts with `custom-`, which no built-in ID does. Never changes. */
		id: text('id').primaryKey(),
		userId: userId(),
		name: text('name').notNull(),
		equipment: text('equipment').$type<EquipmentType>().notNull(),
		mainMuscles: text('main_muscles', { mode: 'json' }).$type<Muscle[]>().notNull(),
		secondaryMuscles: text('secondary_muscles', { mode: 'json' }).$type<Muscle[]>().notNull(),
		/** Left out of search, but still usable in history and setups. */
		isHidden: integer('is_hidden', { mode: 'boolean' }).notNull().default(false),
		/** Chosen by whoever asked for the exercise, so that sending it again adds nothing. */
		requestId: text('request_id').notNull(),
		createdAt: createdAt()
	},
	(table) => [unique('custom_exercises_user_request').on(table.userId, table.requestId)]
);

/**
 * The weights each person can load. Only `src/lib/server/equipment/` reads and writes it. Setups
 * never hold equipment, so that they're safe to share.
 */
export const equipment = sqliteTable(
	'equipment',
	{
		/** History holds it, so it's never reused. */
		id: text('id')
			.primaryKey()
			.$defaultFn(() => randomUUID()),
		userId: userId(),
		name: text('name').notNull(),
		/** No check constraint, so that a new type in the library needs no migration. */
		type: text('type').$type<EquipmentType>().notNull(),
		weights: text('weights', { mode: 'json' }).$type<Weights>().notNull(),
		/** What a barbell weighs on its own. Null if it wasn't entered, or for any other type. */
		barKg: real('bar_kg'),
		createdAt: createdAt(),
		/** When it was removed. The row stays, to keep its name for history. */
		removedAt: integer('removed_at', { mode: 'timestamp_ms' })
	},
	(table) => [index('equipment_user').on(table.userId)]
);

/**
 * Every setup a person has had since they last cleared their training data. The highest number is the
 * current one, and no number is used twice. Only `src/lib/server/setups/` adds and deletes rows.
 */
export const setupRevisions = sqliteTable(
	'setup_revisions',
	{
		userId: userId(),
		revision: integer('revision').notNull(),
		setup: text('setup', { mode: 'json' }).$type<Setup>().notNull(),
		createdAt: createdAt()
	},
	(table) => [primaryKey({ columns: [table.userId, table.revision] })]
);

/** Setups that a person, or their agent, suggested in place of the current one. */
export const setupProposals = sqliteTable(
	'setup_proposals',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		userId: userId(),
		/** The revision that was current when this was proposed. */
		baseRevision: integer('base_revision').notNull(),
		/** The whole proposed setup, not only what differs. */
		setup: text('setup', { mode: 'json' }).$type<Setup>().notNull(),
		/**
		 * The custom exercises that came with an imported setup, under the IDs that `setup` uses.
		 * Approving adds the ones the person doesn't have. Null if the proposal isn't an import.
		 */
		importedExercises: text('imported_exercises', { mode: 'json' }).$type<
			SetupExport['exercises']
		>(),
		/**
		 * Chosen by the agent that proposed this, so that sending it again adds nothing. Null if it
		 * didn't come from `propose_change`, or is from before the tool took one.
		 */
		requestId: text('request_id'),
		status: text('status', { enum: ['waiting', 'approved', 'rejected'] })
			.notNull()
			.default('waiting'),
		createdAt: createdAt(),
		/** When it was approved or rejected. Null while it's waiting. */
		decidedAt: integer('decided_at', { mode: 'timestamp_ms' })
	},
	(table) => [
		index('setup_proposals_user').on(table.userId),
		unique('setup_proposals_user_request').on(table.userId, table.requestId),
		check('setup_proposals_status', sql`${table.status} in ('waiting', 'approved', 'rejected')`)
	]
);

// History. Only `src/lib/server/history/` reads and writes these three tables. Exercises, equipment
// and setup revisions are plain values with no foreign keys, so that changing or deleting one never
// changes history.

/** Workouts people did. Not to be confused with `sessions`, which holds who's signed in. */
export const workoutSessions = sqliteTable(
	'workout_sessions',
	{
		userId: userId(),
		/** A UUID made on the device. Only unique for its person, so no one can block another's. */
		id: text('id').notNull(),
		/** The calendar date where the person was, as YYYY-MM-DD. */
		date: text('date').notNull(),
		startedAt: integer('started_at', { mode: 'timestamp_ms' }).notNull(),
		/** The day's key in the setup, such as `push`. */
		setupDay: text('setup_day').notNull()
	},
	(table) => [
		primaryKey({ columns: [table.userId, table.id] }),
		index('workout_sessions_user_date').on(table.userId, table.date)
	]
);

/** What a set says was done. A stored set and each of its earlier versions hold the same. */
const setValues = () => ({
	sessionId: text('session_id').notNull(),
	exercise: text('exercise').notNull(),
	equipment: text('equipment').notNull(),
	/** The exercise's place in the workout, from 1. All sets of one exercise there share it. */
	position: integer('position').notNull(),
	weightKg: real('weight_kg').notNull(),
	fullReps: integer('full_reps').notNull(),
	partialReps: integer('partial_reps').notNull(),
	restPauseReps: integer('rest_pause_reps').notNull(),
	isWarmup: integer('is_warmup', { mode: 'boolean' }).notNull(),
	reachedFailure: integer('reached_failure', { mode: 'boolean' }).notNull(),
	setupRevision: integer('setup_revision').notNull(),
	completedAt: integer('completed_at', { mode: 'timestamp_ms' }).notNull()
});

/** Each set as it is now. */
export const workoutSets = sqliteTable(
	'workout_sets',
	{
		userId: userId(),
		/** A UUID made on the device, like a session's. */
		id: text('id').notNull(),
		...setValues(),
		/** Hidden from history. The row stays, so that the set can be put back. */
		isRemoved: integer('is_removed', { mode: 'boolean' }).notNull().default(false)
	},
	(table) => [
		primaryKey({ columns: [table.userId, table.id] }),
		// Includes the person, so a set can't belong to someone else's session.
		foreignKey({
			columns: [table.userId, table.sessionId],
			foreignColumns: [workoutSessions.userId, workoutSessions.id]
		}).onDelete('cascade'),
		index('workout_sets_user_session').on(table.userId, table.sessionId),
		index('workout_sets_user_exercise').on(table.userId, table.exercise)
	]
);

/**
 * The edit log: every version of each set that has been edited, including the first send and the
 * version in use. Rows never change. A set that has never been edited has none.
 */
export const workoutSetVersions = sqliteTable(
	'workout_set_versions',
	{
		userId: userId(),
		setId: text('set_id').notNull(),
		/** The edit's ID, a UUID made on the device. For the first send, it's the set's own ID. */
		id: text('id').notNull(),
		...setValues(),
		isRemoved: integer('is_removed', { mode: 'boolean' }).notNull(),
		/** By the device's clock, so it can be in the future. Null for the first send. */
		editedAt: integer('edited_at', { mode: 'timestamp_ms' }),
		/** By the server's clock. Null for the first send. */
		receivedAt: integer('received_at', { mode: 'timestamp_ms' })
	},
	(table) => [
		primaryKey({ columns: [table.userId, table.setId, table.id] }),
		foreignKey({
			columns: [table.userId, table.setId],
			foreignColumns: [workoutSets.userId, workoutSets.id]
		}).onDelete('cascade')
	]
);
