// Shows what a proposed setup would have done. Every function takes the person's user ID, and only
// reaches that person's data.

import { TransactionRollbackError } from 'drizzle-orm';
import type { WeightUnit } from '../../voice/index.ts';
import type { Db } from '../db/index.ts';
import { equipmentNames, listEquipment } from '../equipment/index.ts';
import { listUserExercises } from '../exercises/index.ts';
import { readHistory } from '../history/index.ts';
import { toCurrentFormat } from '../setups/current-format.ts';
import { currentRevision, readProposal } from '../setups/index.ts';
import { replaySetups, type Replay } from './replay.ts';

export type {
	NewExercise,
	NotCompared,
	PlannedTarget,
	Replay,
	SessionExercise,
	TargetDifference
} from './replay.ts';

/** The history API only takes dates in this range. */
const ALL_DATES = { from: '0000-01-01', to: '9999-12-31' };

/**
 * Compares the targets that the person's current setup and one of their proposals would have set in
 * their last 10 sessions. The sentences give weights in `unit`. Nothing is saved.
 *
 * Returns undefined if there's no such proposal, or if it's someone else's.
 */
export function replayProposal(
	db: Db,
	userId: number,
	proposalId: number,
	unit: WeightUnit
): Replay | undefined {
	return withoutSaving(db, () => {
		const proposal = readProposal(db, userId, proposalId);
		if (!proposal) return undefined;

		// An imported setup can use exercises that aren't added until it's approved.
		const { exercisesToAdd } = proposal;
		const pendingIds = exercisesToAdd.map(({ id }) => id);
		const exercises = [...listUserExercises(db, userId), ...exercisesToAdd];

		const active = toCurrentFormat(db, userId, currentRevision(db, userId).setup);
		const proposed = toCurrentFormat(db, userId, proposal.setup, pendingIds);
		if (!active.ok || !proposed.ok) return unreadableSetup();

		return replaySetups({
			active: active.setup,
			proposed: proposed.setup,
			sessions: readHistory(db, userId, ALL_DATES),
			equipment: listEquipment(db, userId),
			equipmentNames: equipmentNames(db, userId),
			exerciseNames: new Map(exercises.map(({ id, name }) => [id, name])),
			unit
		});
	});
}

/**
 * Undoes anything that `read` writes. Reading a person's setup or equipment for the first time
 * stores their defaults, and a replay must change nothing.
 */
function withoutSaving<Result>(db: Db, read: () => Result): Result {
	let result: Result;
	try {
		db.transaction((transaction) => {
			result = read();
			transaction.rollback();
		});
	} catch (error) {
		if (!(error instanceof TransactionRollbackError)) throw error;
	}
	return result!;
}

const unreadableSetup = (): Replay => ({
	outcome: 'setupUnreadable',
	summary:
		"The proposal can't be replayed, because one of the two setups is in a format that this version of Ironaut can't migrate.",
	sessionCount: 0,
	differences: [],
	newExercises: [],
	notCompared: []
});
