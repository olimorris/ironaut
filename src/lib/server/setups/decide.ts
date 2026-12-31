// Approving, rejecting and restoring: the only code that changes which setup is in effect after the
// first, apart from `migrate-current.ts` when the app starts. Only a signed-in person can do these,
// so each function takes the request's cookies and checks the session itself. Don't add one that
// takes a user ID, and never import this file from `/api/v1/` or `/mcp`, or an agent could approve
// its own proposal. See the ADR on setup revisions.

import type { Cookies } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { replaceExerciseIds, type Setup, type SetupError } from '../../setup/index.ts';
import { signedInUser } from '../auth/sessions.ts';
import type { Db } from '../db/index.ts';
import { setupProposals, setupRevisions } from '../db/schema.ts';
import { addImportedExercises, replaceTakenIds } from '../exercises/imported.ts';
import { toCurrentFormat } from './current-format.ts';
import { currentRevision, isOutOfDate, readRevision, type Revision } from './index.ts';

type NotSignedIn = { notSignedIn: true };
/** Also covers what belongs to someone else, so that nobody can tell it exists. */
type NotFound = { notFound: true };
type AlreadyDecided = { alreadyDecided: 'approved' | 'rejected' };

/**
 * Makes a waiting proposal the person's current setup, and adds the custom exercises that an
 * imported one came with, all or nothing. If their setup or Ironaut's setup format has
 * changed since it was proposed, nothing changes, and `outOfDate` is the current revision.
 */
export function approveProposal(
	db: Db,
	cookies: Cookies,
	proposalId: number
): { current: Revision } | { outOfDate: Revision } | AlreadyDecided | NotFound | NotSignedIn {
	return asSignedInPerson(db, cookies, (userId) => {
		const found = findWaitingProposal(db, userId, proposalId);
		if (!('proposal' in found)) return found;

		const { baseRevision, setup, status } = found.proposal;
		const current = currentRevision(db, userId);
		if (isOutOfDate({ status, baseRevision, format: setup.schema }, current)) {
			return { outOfDate: current };
		}

		const setupToSave = addProposalsExercises(db, userId, found.proposal);
		markDecided(db, proposalId, 'approved');
		return { current: addRevision(db, userId, setupToSave) };
	});
}

/** Turns down a waiting proposal. The person's setup stays as it is. */
export function rejectProposal(
	db: Db,
	cookies: Cookies,
	proposalId: number
): { rejected: true } | AlreadyDecided | NotFound | NotSignedIn {
	return asSignedInPerson(db, cookies, (userId) => {
		const found = findWaitingProposal(db, userId, proposalId);
		if (!('proposal' in found)) return found;

		markDecided(db, proposalId, 'rejected');
		return { rejected: true };
	});
}

/**
 * Puts an earlier setup back into effect, by adding it again as the newest revision. One in an older
 * format is migrated first. If it can't be, nothing changes, and `errors` says why. Restoring the
 * current revision adds nothing.
 */
export function restoreRevision(
	db: Db,
	cookies: Cookies,
	revision: number
):
	| { current: Revision }
	| { alreadyCurrent: true }
	| { errors: SetupError[] }
	| NotFound
	| NotSignedIn {
	return asSignedInPerson(db, cookies, (userId) => {
		const earlier = readRevision(db, userId, revision);
		if (!earlier) return { notFound: true };
		if (earlier.revision === currentRevision(db, userId).revision) return { alreadyCurrent: true };

		const migrated = toCurrentFormat(db, userId, earlier.setup);
		if (!migrated.ok) return { errors: migrated.errors };
		return { current: addRevision(db, userId, migrated.setup) };
	});
}

/** Runs `decide` in one transaction, for whoever the cookies say is signed in. */
function asSignedInPerson<Result>(
	db: Db,
	cookies: Cookies,
	decide: (userId: number) => Result
): Result | NotSignedIn {
	return db.transaction(
		() => {
			const user = signedInUser(db, cookies);
			return user ? decide(user.id) : { notSignedIn: true };
		},
		{ behavior: 'immediate' }
	);
}

function findWaitingProposal(
	db: Db,
	userId: number,
	proposalId: number
): { proposal: typeof setupProposals.$inferSelect } | AlreadyDecided | NotFound {
	const proposal = db
		.select()
		.from(setupProposals)
		.where(and(eq(setupProposals.id, proposalId), eq(setupProposals.userId, userId)))
		.get();
	if (!proposal) return { notFound: true };
	if (proposal.status !== 'waiting') return { alreadyDecided: proposal.status };
	return { proposal };
}

/**
 * Adds an imported proposal's exercises, and returns the setup to save. Any ID that has been taken
 * since the import is replaced, in the setup and in the proposal's record of it.
 */
function addProposalsExercises(
	db: Db,
	userId: number,
	{ id, setup, importedExercises }: typeof setupProposals.$inferSelect
): Setup {
	if (!importedExercises) return setup;

	const { exercises, newIds } = replaceTakenIds(db, userId, importedExercises);
	addImportedExercises(db, userId, exercises);
	if (newIds.size === 0) return setup;

	const renumbered = replaceExerciseIds(setup, newIds);
	db.update(setupProposals)
		.set({ setup: renumbered, importedExercises: exercises })
		.where(eq(setupProposals.id, id))
		.run();
	return renumbered;
}

function markDecided(db: Db, proposalId: number, status: 'approved' | 'rejected') {
	db.update(setupProposals)
		.set({ status, decidedAt: new Date() })
		.where(eq(setupProposals.id, proposalId))
		.run();
}

function addRevision(db: Db, userId: number, setup: Setup): Revision {
	const revision = currentRevision(db, userId).revision + 1;
	db.insert(setupRevisions).values({ userId, revision, setup }).run();
	return currentRevision(db, userId);
}
