import type { Cookies } from '@sveltejs/kit';
import type { Db } from '../db/index.ts';
import { findUser, loginKey, type User } from './accounts.ts';
import { rememberDevice } from './devices.ts';
import { startVisitorGuess, type Visitor } from './guesses.ts';
import { accountLimit } from './limits.ts';
import { verifyPassword } from './passwords.ts';
import { startSession } from './sessions.ts';

/**
 * Checks an email or username with a password. It doesn't sign the person in: `finishSignIn` does.
 * `wait` is how many milliseconds until the next guess. `wrong` covers an account that doesn't exist.
 */
export async function checkPassword(
	db: Db,
	visitor: Visitor,
	login: string,
	password: string
): Promise<{ user: User } | { wrong: true } | { wait: number }> {
	const user = findUser(db, login);

	const guess = startVisitorGuess(db, visitor, user?.id, accountLimit(loginKey(login)));
	if ('wait' in guess) return guess;

	if (!(await verifyPassword(password, user?.passwordHash)) || !user) return { wrong: true };

	guess.right();
	return { user };
}

/**
 * Signs someone in once their password or setup code has been accepted. This is the only way to a
 * new session, so anything else that sign-in has to ask for goes here.
 */
export function finishSignIn(db: Db, cookies: Cookies, user: User) {
	rememberDevice(db, cookies, user.id);
	startSession(db, cookies, user.id);
}
