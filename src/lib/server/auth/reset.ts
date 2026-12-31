import { and, eq, ne } from 'drizzle-orm';
import type { Db } from '../db/index.ts';
import { sessions, users } from '../db/schema.ts';
import type { User } from './accounts.ts';
import { clearAccountLimits } from './limits.ts';
import { hashPassword } from './passwords.ts';

// `scripts/reset-password.ts` runs this with plain Node, so nothing it imports can use `$app`.

/** For someone changing their own password, who has just given the current one. */
interface OwnChange {
	/** The hash of the session that stays signed in. */
	keptSession: string | undefined;
	/** The stored hash that the current password matched. */
	checkedPasswordHash: string;
}

/**
 * Sets a new password. Every way to set one for an existing account goes through this, so that the
 * same things end:
 *
 * - the person's sessions, except the one they're changing it from
 * - the waits and counts from wrong guesses at the account
 *
 * Check the password with `passwordProblem` first. Returns false, having changed nothing, if the
 * password was changed by something else since `ownChange` was checked.
 */
export async function setPassword(
	db: Db,
	user: User,
	newPassword: string,
	ownChange?: OwnChange
): Promise<boolean> {
	const passwordHash = await hashPassword(newPassword);

	return db.transaction(
		() => {
			if (ownChange && storedHash(db, user.id) !== ownChange.checkedPasswordHash) return false;

			db.update(users).set({ passwordHash }).where(eq(users.id, user.id)).run();
			endSessions(db, user.id, ownChange?.keptSession);
			clearAccountLimits(db, user);
			return true;
		},
		{ behavior: 'immediate' }
	);
}

const storedHash = (db: Db, userId: number) =>
	db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId)).get()?.hash;

function endSessions(db: Db, userId: number, keptSession: string | undefined) {
	const ofUser = eq(sessions.userId, userId);
	const ending = keptSession ? and(ofUser, ne(sessions.tokenHash, keptSession)) : ofUser;
	db.delete(sessions).where(ending).run();
}
