import { eq } from 'drizzle-orm';
import type { Db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { hashPassword, passwordProblem } from './passwords.ts';

export type User = typeof users.$inferSelect;

export interface NewAccount {
	username: string;
	/** Blank for none. */
	email: string;
	password: string;
	role: User['role'];
}

export type AccountProblems = Partial<Record<'username' | 'email' | 'password', string>>;

/** The form of a username or email that's stored and looked up, so that case doesn't matter. */
export const loginKey = (login: string) => login.trim().normalize('NFKC').toLowerCase();

/** Matches an account by email or username. Only emails have an `@`. */
function hasLogin(login: string) {
	const key = loginKey(login);
	return eq(key.includes('@') ? users.email : users.usernameKey, key);
}

/** Finds an account by email or username. */
export const findUser = (db: Db, login: string): User | undefined =>
	db.select().from(users).where(hasLogin(login)).get();

/**
 * Finds an account as `findUser` does, in a database that may still need upgrading. It reads only
 * columns that `users` has always had.
 */
export const findUserBeforeUpgrade = (
	db: Db,
	login: string
): Pick<User, 'id' | 'username'> | undefined =>
	db.select({ id: users.id, username: users.username }).from(users).where(hasLogin(login)).get();

/** Every new password gets a new hash, even the same password again, so this shows if it was reset. */
export const passwordHashOf = (db: Db, userId: number) =>
	db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId)).get()?.hash;

export const hasAccounts = (db: Db) =>
	db.select({ id: users.id }).from(users).limit(1).get() !== undefined;

/**
 * Creates an account. This is the only place that does.
 *
 * `claim` checks the caller's right to create it, such as there being no accounts yet. It runs in the same
 * transaction, just before the account is added, so two requests can't both use one claim. If it
 * returns false there's no account, and `problems` is empty.
 */
export async function createAccount(
	db: Db,
	{ username, email, password, role }: NewAccount,
	claim: () => boolean
): Promise<{ user: User } | { problems: AccountProblems }> {
	const values = {
		username: username.trim(),
		usernameKey: loginKey(username),
		email: loginKey(email) || null,
		role
	};

	const problems = findProblems(values, password);
	if (Object.keys(problems).length > 0) return { problems };

	const passwordHash = await hashPassword(password);

	return db.transaction(
		() => {
			const taken: AccountProblems = {};
			if (findUser(db, values.usernameKey)) taken.username = 'That username is taken.';
			if (values.email && findUser(db, values.email)) taken.email = 'That email is taken.';
			if (Object.keys(taken).length > 0) return { problems: taken };

			if (!claim()) return { problems: {} };
			return {
				user: db
					.insert(users)
					.values({ ...values, passwordHash })
					.returning()
					.get()
			};
		},
		{ behavior: 'immediate' }
	);
}

function usernameProblem(usernameKey: string): string | undefined {
	if (!usernameKey) return 'Enter a username.';
	if (usernameKey.includes('@')) return "A username can't contain @.";
	if (usernameKey.length > 50) return 'Use at most 50 characters.';
	if (/\p{Cc}/u.test(usernameKey)) return 'Use only letters, numbers and symbols.';
}

function findProblems(
	{ usernameKey, email }: { usernameKey: string; email: string | null },
	password: string
): AccountProblems {
	const problems: AccountProblems = {};

	const username = usernameProblem(usernameKey);
	if (username) problems.username = username;

	if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email))) {
		problems.email = 'Enter an email like ann@example.com, or leave it empty.';
	}

	const problem = passwordProblem(password);
	if (problem) problems.password = problem;

	return problems;
}
