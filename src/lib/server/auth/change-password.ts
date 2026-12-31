import type { Db } from '../db/index.ts';
import type { Visitor } from './guesses.ts';
import { waitMessage } from './limits.ts';
import { passwordProblem } from './passwords.ts';
import { setPassword } from './reset.ts';
import { sessionHash } from './sessions.ts';
import { checkPassword } from './sign-in.ts';

export interface PasswordChange {
	currentPassword: string;
	newPassword: string;
}

export type PasswordChangeProblems = Partial<Record<keyof PasswordChange, string>>;

const WRONG_PASSWORD = { currentPassword: "That isn't your current password." };

/**
 * Changes the password of whoever is signed in, and keeps this device signed in. Returns what's
 * wrong if it can't, or undefined once it's changed.
 */
export async function changeOwnPassword(
	db: Db,
	visitor: Visitor,
	username: string,
	{ currentPassword, newPassword }: PasswordChange
): Promise<PasswordChangeProblems | undefined> {
	const problem = passwordProblem(newPassword);
	if (problem) return { newPassword: problem };

	const result = await checkPassword(db, visitor, username, currentPassword);
	if ('wait' in result) return { currentPassword: waitMessage(result.wait) };
	if ('wrong' in result) return WRONG_PASSWORD;

	const changed = await setPassword(db, result.user, newPassword, {
		keptSession: sessionHash(visitor.cookies),
		checkedPasswordHash: result.user.passwordHash
	});
	if (!changed) return WRONG_PASSWORD;
}
