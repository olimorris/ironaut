// Reading setups and proposing changes to them. Every function takes the person's user ID, and only
// reaches that person's setups. Nothing here can put a change into effect: that's in `decide.ts`,
// which the API and agents' connections must never import.

import { and, desc, eq } from 'drizzle-orm';
import { defaultSetup } from '../../setup/built-in/default.ts';
import { validateSetup, type Setup, type SetupError } from '../../setup/index.ts';
import type { Db } from '../db/index.ts';
import { setupProposals, setupRevisions } from '../db/schema.ts';
import { listUserExercises, userExerciseIds } from '../exercises/index.ts';
import { describeChanges } from './describe-changes.ts';

export { describeChanges } from './describe-changes.ts';

export interface RevisionSummary {
	/** Counts up from 1 for each person. */
	revision: number;
	createdAt: Date;
}

export interface Revision extends RevisionSummary {
	setup: Setup;
}

export interface ProposalSummary {
	id: number;
	status: (typeof setupProposals.$inferSelect)['status'];
	/** The revision that the proposal would replace. */
	baseRevision: number;
	createdAt: Date;
	/** When it was approved or rejected. Null while it's waiting. */
	decidedAt: Date | null;
}

export interface Proposal extends ProposalSummary {
	setup: Setup;
	/** What it changes in its base revision, as plain English sentences. */
	changes: string[];
}

const revisionSummaryColumns = {
	revision: setupRevisions.revision,
	createdAt: setupRevisions.createdAt
};
const revisionColumns = { ...revisionSummaryColumns, setup: setupRevisions.setup };

const proposalSummaryColumns = {
	id: setupProposals.id,
	status: setupProposals.status,
	baseRevision: setupProposals.baseRevision,
	createdAt: setupProposals.createdAt,
	decidedAt: setupProposals.decidedAt
};

/** The person's setup. The first time it's needed, the default setup is stored as revision 1. */
export function currentRevision(db: Db, userId: number): Revision {
	const current = latestRevision(db, userId);
	if (current) return current;

	// If another request has just stored it, this adds nothing.
	db.insert(setupRevisions)
		.values({ userId, revision: 1, setup: defaultSetup })
		.onConflictDoNothing()
		.run();
	return latestRevision(db, userId)!;
}

function latestRevision(db: Db, userId: number): Revision | undefined {
	return db
		.select(revisionColumns)
		.from(setupRevisions)
		.where(eq(setupRevisions.userId, userId))
		.orderBy(desc(setupRevisions.revision))
		.limit(1)
		.get();
}

/** Newest first, so the current revision is the first. */
export function listRevisions(db: Db, userId: number): RevisionSummary[] {
	currentRevision(db, userId);
	return db
		.select(revisionSummaryColumns)
		.from(setupRevisions)
		.where(eq(setupRevisions.userId, userId))
		.orderBy(desc(setupRevisions.revision))
		.all();
}

/** Returns undefined if the person has no revision with that number. */
export function readRevision(db: Db, userId: number, revision: number): Revision | undefined {
	currentRevision(db, userId);
	return db
		.select(revisionColumns)
		.from(setupRevisions)
		.where(and(eq(setupRevisions.userId, userId), eq(setupRevisions.revision, revision)))
		.get();
}

/**
 * Saves a whole new setup to wait for the person's approval. Nothing is saved if `baseRevision`
 * isn't the current revision, or if the setup is invalid. `outOfDate` is the current revision.
 */
export function proposeSetup(
	db: Db,
	userId: number,
	{ setup, baseRevision }: { setup: unknown; baseRevision: number }
): { proposal: Proposal } | { outOfDate: Revision } | { errors: SetupError[] } {
	return db.transaction(
		() => {
			const current = currentRevision(db, userId);
			if (baseRevision !== current.revision) return { outOfDate: current };

			const validation = validateSetup(setup, userExerciseIds(db, userId));
			if (!validation.ok) return { errors: validation.errors };

			const { id } = db
				.insert(setupProposals)
				.values({ userId, baseRevision, setup: validation.setup })
				.returning({ id: setupProposals.id })
				.get();
			return { proposal: readProposal(db, userId, id)! };
		},
		{ behavior: 'immediate' }
	);
}

/** Newest first. */
export function listProposals(db: Db, userId: number): ProposalSummary[] {
	return db
		.select(proposalSummaryColumns)
		.from(setupProposals)
		.where(eq(setupProposals.userId, userId))
		.orderBy(desc(setupProposals.id))
		.all();
}

/** Returns undefined if there's no such proposal, or if it's someone else's. */
export function readProposal(db: Db, userId: number, id: number): Proposal | undefined {
	const proposal = db
		.select({ ...proposalSummaryColumns, setup: setupProposals.setup })
		.from(setupProposals)
		.where(and(eq(setupProposals.id, id), eq(setupProposals.userId, userId)))
		.get();
	if (!proposal) return undefined;

	const base = readRevision(db, userId, proposal.baseRevision)!;
	const changes = describeChanges(base.setup, proposal.setup, userExerciseNames(db, userId));
	return { ...proposal, changes };
}

/** The names to give `describeChanges` for this person's setups, by exercise ID. */
export function userExerciseNames(db: Db, userId: number): ReadonlyMap<string, string> {
	return new Map(listUserExercises(db, userId).map(({ id, name }) => [id, name]));
}
