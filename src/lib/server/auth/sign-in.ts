import type { Cookies } from '@sveltejs/kit';
import type { Db } from '../db/index.ts';
import { checkCode, type CodeResult } from '../two-factor/check.ts';
import { hasTwoFactor } from '../two-factor/store.ts';
import { findUser, loginKey, passwordHashOf, type User } from './accounts.ts';
import { rememberDevice } from './devices.ts';
import { startVisitorGuess, type Visitor } from './guesses.ts';
import { accountLimit } from './limits.ts';
import { verifyPassword } from './passwords.ts';
import { endPendingSignIn, pendingUser, startPendingSignIn } from './pending.ts';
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

	// It may have been reset while it was being checked.
	if (passwordHashOf(db, user.id) !== user.passwordHash) return { wrong: true };

	guess.right();
	return { user };
}

/**
 * Signs someone in once their password or setup code has been accepted. With 2FA on they aren't
 * signed in yet: it returns `needsCode`, and `enterCode` does the rest. These two are the only ways to
 * a new session, so anything else that sign-in has to ask for goes here.
 *
 * Returns `wrong`, having changed nothing, if the account's password is no longer the one in `user`,
 * or the account is gone. Otherwise someone who only knows the old password could get a session, or
 * reach the code step, just after the change had ended the others.
 */
export function finishSignIn(
	db: Db,
	cookies: Cookies,
	user: User
): { needsCode: boolean } | { wrong: true } {
	return db.transaction(
		() => {
			if (passwordHashOf(db, user.id) !== user.passwordHash) return { wrong: true };

			if (hasTwoFactor(db, user.id)) {
				startPendingSignIn(db, cookies, user.id);
				return { needsCode: true };
			}
			signIn(db, cookies, user.id);
			return { needsCode: false };
		},
		// `scripts/reset-password.ts` can change the password from another process.
		{ behavior: 'immediate' }
	);
}

/** The step after the password. `expired` means the password has to be entered again. */
export function enterCode(db: Db, visitor: Visitor, code: string): CodeResult | { expired: true } {
	// One transaction, so the reset commands can't cancel this sign-in between the check and the session.
	return db.transaction(
		() => {
			const user = pendingUser(db, visitor.cookies);
			if (!user) return { expired: true };

			const result = checkCode(db, visitor, user.id, code);
			if ('accepted' in result) signIn(db, visitor.cookies, user.id);
			return result;
		},
		{ behavior: 'immediate' }
	);
}

function signIn(db: Db, cookies: Cookies, userId: number) {
	endPendingSignIn(db, cookies);
	rememberDevice(db, cookies, userId);
	startSession(db, cookies, userId);
}
