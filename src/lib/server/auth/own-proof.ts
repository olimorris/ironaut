import type { Db } from '../db/index.ts';
import { checkCode } from '../two-factor/check.ts';
import { codeProblem, type Proof, type ProofProblems } from '../two-factor/manage.ts';
import { hasTwoFactor } from '../two-factor/store.ts';
import { passwordHashOf } from './accounts.ts';
import type { Visitor } from './guesses.ts';
import { waitMessage } from './limits.ts';
import { checkPassword } from './sign-in.ts';

/**
 * Makes a change if the password is right and, for someone with 2FA on, the code is too. It's for
 * changes that aren't about 2FA itself, which `two-factor/manage.ts` makes. Wrong guesses count
 * towards the usual limits.
 */
export async function withOwnProof<T>(
	db: Db,
	visitor: Visitor,
	{ id, username }: { id: number; username: string },
	{ password, code }: Proof,
	change: () => T
): Promise<{ done: T } | { problems: ProofProblems }> {
	// The password goes first, so a slip in it doesn't use up the code.
	const result = await checkPassword(db, visitor, username, password);
	if ('wait' in result) return { problems: { password: waitMessage(result.wait) } };
	const wrongPassword = { problems: { password: "That isn't your password." } };
	if ('wrong' in result) return wrongPassword;

	// One transaction, so the reset commands can't change the password or turn 2FA off between the
	// checks and the change.
	return db.transaction(
		() => {
			if (passwordHashOf(db, id) !== result.user.passwordHash) return wrongPassword;
			if (hasTwoFactor(db, id)) {
				const problem = codeProblem(checkCode(db, visitor, id, code));
				if (problem) return { problems: { code: problem } };
			}
			return { done: change() };
		},
		{ behavior: 'immediate' }
	);
}
