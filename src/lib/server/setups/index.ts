// Reading setups and proposing changes to them. Every function takes the person's user ID, and only
// reaches that person's setups. Nothing here can put a change into effect, including a person's own
// edit: that's in `decide.ts`, which the API and agents' connections must never import, and
// `migrate-current.ts`, which runs when the app starts.

import { and, count, desc, eq, sql } from 'drizzle-orm';
import { defaultSetup } from '../../setup/built-in/default.ts';
import {
	currentFormat,
	validateSetup,
	type Setup,
	type SetupError,
	type SetupValidation
} from '../../setup/index.ts';
import type { Db } from '../db/index.ts';
import { setupProposals, setupRevisions } from '../db/schema.ts';
import { importedExercisesToAdd, type ImportedExercise } from '../exercises/imported.ts';
import { listUserExercises, userExerciseIds } from '../exercises/index.ts';
import { usedWorkoutKeys } from '../history/setup-days.ts';
import { toCurrentFormat } from './current-format.ts';
import { describeChanges } from './describe-changes.ts';

export { describeChanges } from './describe-changes.ts';

export interface RevisionSummary {
	/** Counts up for each person, from 1. It carries on after they clear their training data. */
	revision: number;
	createdAt: Date;
}

export interface Revision extends RevisionSummary {
	/** As it was saved, so an earlier revision can be in an older format than this type says. */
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
	/**
	 * True if it's waiting but can only be rejected, because the setup has changed since or Ironaut's
	 * setup format has.
	 */
	isOutOfDate: boolean;
}

export interface Proposal extends ProposalSummary {
	setup: Setup;
	/** What it changes in its base revision, as plain English sentences. */
	changes: string[];
	/** The custom exercises that approving it would add. Only a waiting import has any. */
	exercisesToAdd: ImportedExercise[];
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

/** Undefined if the person's setup has never been used, so nothing is stored yet. */
export function latestRevision(db: Db, userId: number): Revision | undefined {
	return db
		.select(revisionColumns)
		.from(setupRevisions)
		.where(eq(setupRevisions.userId, userId))
		.orderBy(desc(setupRevisions.revision))
		.limit(1)
		.get();
}

/** Doesn't store the default setup, unlike reading the revisions. */
export const countRevisions = (db: Db, userId: number): number =>
	db.select({ count: count() }).from(setupRevisions).where(eq(setupRevisions.userId, userId)).get()!
		.count;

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

export interface SetupToEdit {
	/** In the current format. */
	setup: Setup;
	/** The revision to give `saveEditedSetup`. */
	revision: number;
	/** The keys in history, which a new workout must not take. */
	usedWorkoutKeys: ReadonlySet<string>;
	/** True if a proposal can still be approved, which saving an edit would put out of date. */
	hasWaitingProposal: boolean;
}

/**
 * What's needed to start editing the person's setup by hand. `errors` says why a setup in an older
 * format can't be edited.
 */
export function readSetupToEdit(db: Db, userId: number): SetupToEdit | { errors: SetupError[] } {
	const current = currentRevision(db, userId);
	const migrated = toCurrentFormat(db, userId, current.setup);
	if (!migrated.ok) return { errors: migrated.errors };

	return {
		setup: migrated.setup,
		revision: current.revision,
		usedWorkoutKeys: usedWorkoutKeys(db, userId),
		hasWaitingProposal: listProposals(db, userId).some(
			({ status, isOutOfDate }) => status === 'waiting' && !isOutOfDate
		)
	};
}

/**
 * Saves a whole new setup to wait for the person's approval. Nothing is saved if `baseRevision`
 * isn't the current revision, or if the setup is invalid. `outOfDate` is the current revision.
 *
 * If the person has already used the request ID, nothing is checked or saved: the proposal it added
 * is returned, with `isNew` false. Without a request ID, every call is a new proposal.
 */
export function proposeSetup(
	db: Db,
	userId: number,
	{ setup, baseRevision, requestId }: { setup: unknown; baseRevision: number; requestId?: string }
): { proposal: Proposal; isNew: boolean } | { outOfDate: Revision } | { errors: SetupError[] } {
	return db.transaction(
		() => {
			// This comes before the other checks, because the setup may have moved on since the first call.
			const earlier = requestId && findProposalByRequest(db, userId, requestId);
			if (earlier) return { proposal: earlier, isNew: false };

			const current = currentRevision(db, userId);
			if (baseRevision !== current.revision) return { outOfDate: current };

			const validation = validateSetup(setup, userExerciseIds(db, userId));
			if (!validation.ok) return { errors: validation.errors };

			const { id } = db
				.insert(setupProposals)
				.values({ userId, baseRevision, setup: validation.setup, requestId })
				.returning({ id: setupProposals.id })
				.get();
			return { proposal: readProposal(db, userId, id)!, isNew: true };
		},
		{ behavior: 'immediate' }
	);
}

function findProposalByRequest(db: Db, userId: number, requestId: string): Proposal | undefined {
	const found = db
		.select({ id: setupProposals.id })
		.from(setupProposals)
		.where(and(eq(setupProposals.userId, userId), eq(setupProposals.requestId, requestId)))
		.get();
	return found && readProposal(db, userId, found.id);
}

/** Newest first. */
export function listProposals(db: Db, userId: number): ProposalSummary[] {
	const current = currentRevision(db, userId);
	const format = sql<string>`json_extract(${setupProposals.setup}, '$.schema')`;
	return db
		.select({ ...proposalSummaryColumns, format })
		.from(setupProposals)
		.where(eq(setupProposals.userId, userId))
		.orderBy(desc(setupProposals.id))
		.all()
		.map(({ format, ...proposal }) => ({
			...proposal,
			isOutOfDate: isOutOfDate({ ...proposal, format }, current)
		}));
}

/** Whether a proposal is waiting but can no longer be approved. `format` is its setup's `schema`. */
export function isOutOfDate(
	proposal: Pick<ProposalSummary, 'status' | 'baseRevision'> & { format: string },
	current: Revision
): boolean {
	if (proposal.status !== 'waiting') return false;
	return proposal.baseRevision !== current.revision || proposal.format !== currentFormat;
}

/** Returns undefined if there's no such proposal, or if it's someone else's. */
export function readProposal(db: Db, userId: number, id: number): Proposal | undefined {
	const proposal = db
		.select({
			...proposalSummaryColumns,
			setup: setupProposals.setup,
			importedExercises: setupProposals.importedExercises
		})
		.from(setupProposals)
		.where(and(eq(setupProposals.id, id), eq(setupProposals.userId, userId)))
		.get();
	if (!proposal) return undefined;

	const { importedExercises, ...stored } = proposal;
	const imported = importedExercises ?? [];
	const base = readRevision(db, userId, stored.baseRevision)!;
	const outOfDate = isOutOfDate(
		{ ...stored, format: stored.setup.schema },
		currentRevision(db, userId)
	);
	const exercisesToAdd =
		stored.status === 'waiting' ? importedExercisesToAdd(db, userId, imported) : [];
	return {
		...stored,
		isOutOfDate: outOfDate,
		changes: [
			...describeStoredChanges(db, userId, base.setup, stored.setup, imported),
			// One that's out of date can't be approved, so it would swap nothing.
			...(outOfDate ? [] : describeSwaps(db, userId, exercisesToAdd))
		],
		exercisesToAdd
	};
}

/**
 * An exercise to add can have the ID of one of the person's own, such as one they renamed after
 * importing. Approving then gives the imported one a new ID (ADR 0029), which the new setup uses.
 */
function describeSwaps(db: Db, userId: number, toAdd: readonly ImportedExercise[]): string[] {
	const ownNames = userExerciseNames(db, userId);
	return toAdd.flatMap(({ id, name }) => {
		const ownName = ownNames.get(id);
		if (ownName === undefined) return [];
		return [
			`Uses a new exercise, ${JSON.stringify(name)}, in place of your exercise ${JSON.stringify(ownName)}, which you keep but the new setup doesn't use`
		];
	});
}

/** `describeChanges` only reads the current format, so this migrates older setups first. */
function describeStoredChanges(
	db: Db,
	userId: number,
	before: Setup,
	after: Setup,
	imported: readonly ImportedExercise[]
): string[] {
	const migratedBefore = toCurrentFormat(db, userId, before);
	const importedIds = imported.map(({ id }) => id);
	const migratedAfter = toCurrentFormat(db, userId, after, importedIds);
	// The imported names come last: until it's approved, the setup means those by their IDs.
	const names = new Map([
		...userExerciseNames(db, userId),
		...imported.map(({ id, name }) => [id, name] as const)
	]);
	return describeIfReadable(migratedBefore, migratedAfter, names);
}

/** What changed between two setups, or one sentence saying why that can't be listed. */
export function describeIfReadable(
	before: SetupValidation,
	after: SetupValidation,
	exerciseNames: ReadonlyMap<string, string>
): string[] {
	if (!before.ok || !after.ok) {
		return [
			"Replaces the whole setup. The changes can't be listed, because one of the two setups is in a format that this version of Ironaut can't migrate"
		];
	}
	return describeChanges(before.setup, after.setup, exerciseNames);
}

/** The names to give `describeChanges` for this person's setups, by exercise ID. */
export function userExerciseNames(db: Db, userId: number): ReadonlyMap<string, string> {
	return new Map(listUserExercises(db, userId).map(({ id, name }) => [id, name]));
}
