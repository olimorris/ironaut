import { and, eq, ne } from 'drizzle-orm';
import type { Db } from '../db/index.ts';
import { pendingSignIns, sessions, users } from '../db/schema.ts';
import { revokeAllKeys } from '../keys/keys.ts';
import { endAllConnections } from '../oauth/connections.ts';
import { removeAllAddedApps } from '../oauth/added-apps.ts';
import { passwordHashOf, type User } from './accounts.ts';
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
 * - the apps the person added
 * - the person's connected apps
 * - the person's keys
 * - sign-ins that got past the old password and still need a 2FA code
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
			if (ownChange && passwordHashOf(db, user.id) !== ownChange.checkedPasswordHash) return false;

			db.update(users).set({ passwordHash }).where(eq(users.id, user.id)).run();
			endSessions(db, user.id, ownChange?.keptSession);
			removeAllAddedApps(db, user.id);
			endAllConnections(db, user.id);
			revokeAllKeys(db, user.id);
			db.delete(pendingSignIns).where(eq(pendingSignIns.userId, user.id)).run();
			clearAccountLimits(db, user);
			return true;
		},
		{ behavior: 'immediate' }
	);
}

function endSessions(db: Db, userId: number, keptSession: string | undefined) {
	const ofUser = eq(sessions.userId, userId);
	const ending = keptSession ? and(ofUser, ne(sessions.tokenHash, keptSession)) : ofUser;
	db.delete(sessions).where(ending).run();
}
