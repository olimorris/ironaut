import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Visitor } from '../auth/guesses.ts';
import { passwordHashOf } from '../auth/accounts.ts';
import { waitMessage } from '../auth/limits.ts';
import { checkPassword } from '../auth/sign-in.ts';
import type { Db } from '../db/index.ts';
import { authenticators } from '../db/schema.ts';
import { drawQrCode, newKey } from './authenticator.ts';
import { checkCode, checkSetupCode, type CodeResult } from './check.ts';
import { removeTwoFactor, replaceRecoveryCodes } from './store.ts';

/** Who's signed in. */
type Person = { id: number; username: string };

/** A setup that's been left this long has to be started again. */
const SETUP_MAX_AGE = 60 * 60 * 1000;

/**
 * Makes a new key for someone to add to their app, if the password is right. It leaves the key alone
 * if they have 2FA on. Without the password, anyone holding a signed-in phone could turn 2FA on with
 * their own app and lock the owner out.
 */
export const startSetup = (db: Db, visitor: Visitor, person: Person, password: string) =>
	withPassword(db, visitor, person, password, () => {
		const setup = { key: newKey(), createdAt: new Date(), lastPeriod: null };
		db.insert(authenticators)
			.values({ userId: person.id, ...setup })
			.onConflictDoUpdate({
				target: authenticators.userId,
				set: setup,
				setWhere: isNull(authenticators.enabledAt)
			})
			.run();
		return { started: true as const };
	});

/** The key and QR code of a setup that's been started, or undefined if there isn't one. */
export function currentSetup(db: Db, { id, username }: Person) {
	const key = setupKey(db, id);
	return key === undefined ? undefined : { key, qrCode: drawQrCode(key, username) };
}

/** Turns 2FA on if the code is right. `notStarted` means there's no setup to finish. */
export function turnOn(
	db: Db,
	visitor: Visitor,
	userId: number,
	code: string
): { recoveryCodes: string[] } | { problem: string } | { notStarted: true } {
	return db.transaction(
		() => {
			if (setupKey(db, userId) === undefined) return { notStarted: true };

			const problem = codeProblem(checkSetupCode(db, visitor, userId, code));
			if (problem) return { problem };

			db.update(authenticators)
				.set({ enabledAt: new Date() })
				.where(eq(authenticators.userId, userId))
				.run();
			return { recoveryCodes: replaceRecoveryCodes(db, userId) };
		},
		{ behavior: 'immediate' }
	);
}

export interface Proof {
	password: string;
	code: string;
}

export type ProofProblems = Partial<Record<keyof Proof, string>>;

/** Turns 2FA off, if the password and code are right. */
export const turnOff = (db: Db, visitor: Visitor, person: Person, proof: Proof) =>
	withProof(db, visitor, person, proof, () => removeTwoFactor(db, person.id));

/** Makes new recovery codes and cancels the old ones, if the password and code are right. */
export const renewRecoveryCodes = (db: Db, visitor: Visitor, person: Person, proof: Proof) =>
	withProof(db, visitor, person, proof, () => replaceRecoveryCodes(db, person.id));

/** Makes a change to someone's 2FA if the password and code are right. */
const withProof = <T>(
	db: Db,
	visitor: Visitor,
	person: Person,
	{ password, code }: Proof,
	change: () => T
) =>
	withPassword(db, visitor, person, password, (): { done: T } | { problems: ProofProblems } => {
		const problem = codeProblem(checkCode(db, visitor, person.id, code));
		return problem ? { problems: { code: problem } } : { done: change() };
	});

/**
 * Runs `next` if the password is right. The password is checked before any code, so a slip in it
 * doesn't use up the code.
 */
async function withPassword<T>(
	db: Db,
	visitor: Visitor,
	{ id, username }: Person,
	password: string,
	next: () => T
): Promise<T | { problems: ProofProblems }> {
	const result = await checkPassword(db, visitor, username, password);
	if ('wait' in result) return { problems: { password: waitMessage(result.wait) } };
	const wrongPassword = { problems: { password: "That isn't your password." } };
	if ('wrong' in result) return wrongPassword;

	// One transaction, so the reset commands can't change the password or turn 2FA off between the
	// checks and the change.
	return db.transaction(
		() => (passwordHashOf(db, id) === result.user.passwordHash ? next() : wrongPassword),
		{ behavior: 'immediate' }
	);
}

/** What to tell someone about their code, or undefined if it was accepted. */
export function codeProblem(result: CodeResult): string | undefined {
	if ('wait' in result) return waitMessage(result.wait);
	if ('wrong' in result) return "That code didn't work. Each code works once, so try a new one.";
}

const setupKey = (db: Db, userId: number) =>
	db
		.select({ key: authenticators.key })
		.from(authenticators)
		.where(
			and(
				eq(authenticators.userId, userId),
				isNull(authenticators.enabledAt),
				gt(authenticators.createdAt, new Date(Date.now() - SETUP_MAX_AGE))
			)
		)
		.get()?.key;
