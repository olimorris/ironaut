// What the commands that change one account share. Node runs this file as it is, with only the
// production dependencies. It needs `drizzle/` and `src/lib/server/`, and what they import has to be
// named with its file extension.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { findUserBeforeUpgrade, type User } from '../src/lib/server/auth/accounts.ts';
import { openDatabase, type Db } from '../src/lib/server/db/index.ts';
import * as schema from '../src/lib/server/db/schema.ts';

type AccountChange = (db: Db, user: User) => void | Promise<void>;

/**
 * Runs a command on the account named by its only argument. If something's wrong, it prints the
 * message and sets a non-zero exit code.
 *
 * Opening the database upgrades it, so that waits until nothing is left to refuse. `prepareChange`
 * runs before then. It throws if the command should be refused, and otherwise returns the change to
 * make once the database is open.
 */
export async function runOnAccount(
	script: string,
	prepareChange: (username: string) => AccountChange | Promise<AccountChange>
) {
	try {
		const [login, ...extra] = process.argv.slice(2);
		if (!login || extra.length > 0) {
			throw new Error(`Usage: node scripts/${script} <email or username>`);
		}

		const path = existingDatabasePath();
		const account = findAccount(path, login);
		if (!account) throw noAccount(login);
		const change = await prepareChange(account.username);

		const db = openDatabase(path, join(import.meta.dirname, '../drizzle'));
		try {
			const user = db.select().from(schema.users).where(eq(schema.users.id, account.id)).get();
			// The app may have removed the account while the command was asking for a password.
			if (!user) throw noAccount(login);
			await change(db, user);
		} finally {
			db.$client.close();
		}
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	}
}

const noAccount = (login: string) =>
	new Error(`There's no account with the email or username "${login}".`);

function existingDatabasePath(): string {
	const path = process.env.DATABASE_PATH;
	if (!path) {
		throw new Error('DATABASE_PATH is not set. Set it to the path of the SQLite database file.');
	}
	// Opening the database would create it, which would hide a mistake in the path.
	if (!existsSync(path)) throw new Error(`There's no database at ${path}.`);
	return path;
}

/** Looks the account up without upgrading the database or changing anything in it. */
function findAccount(path: string, login: string) {
	let client: Database.Database | undefined;
	try {
		// Not `readonly`, because SQLite then can't read a database whose app was killed during a write:
		// it has to undo the unfinished write first. `query_only` refuses any change of ours.
		client = new Database(path, { fileMustExist: true });
		client.pragma('query_only = ON');

		if (!hasUsersTable(client)) return undefined;
		return findUserBeforeUpgrade(drizzle(client, { schema }), login);
	} catch (cause) {
		const reason = cause instanceof Error ? cause.message : cause;
		throw new Error(`Couldn't read the database at ${path}: ${reason}`, { cause });
	} finally {
		client?.close();
	}
}

/** False for a database from before Ironaut had accounts. */
const hasUsersTable = (client: Database.Database) =>
	client.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'").get() !==
	undefined;
