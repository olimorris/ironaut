// Storing what devices send. A device that was offline when its owner deleted their workouts still has
// them, so anything new from before then is refused. What's already stored gets its usual answer.
//
// The Strong import and `log_workout` add old workouts on purpose, so they call `index.ts` instead.

import type { WorkoutSession, WorkoutSet } from '../../history/index.ts';
import type { Db } from '../db/index.ts';
import { workoutsClearedAt } from './cleared-at.ts';
import { addSession, addSet, editSet, findSession, findSet, hasEdit } from './index.ts';
import type { SetEdit } from './set-edit.ts';

/** Nothing was stored, because it's from before the person cleared their workouts at this time. */
type Cleared = { clearedAt: Date };

/** As `addSession`, unless it started before the clear. */
export const receiveSession = (db: Db, userId: number, session: WorkoutSession) =>
	unlessCleared(db, userId, {
		madeAt: session.startedAt,
		isStored: () => findSession(db, userId, session.id) !== undefined,
		store: () => addSession(db, userId, session)
	});

/** As `addSet`, unless it was done before the clear. */
export const receiveSet = (db: Db, userId: number, set: WorkoutSet) =>
	unlessCleared(db, userId, {
		madeAt: set.completedAt,
		isStored: () => findSet(db, userId, set.id) !== undefined,
		store: () => addSet(db, userId, set)
	});

/**
 * As `editSet`, unless the edit was made before the clear. When the set was done doesn't matter, because
 * an old workout can be imported and corrected after a clear.
 */
export const receiveEdit = (db: Db, userId: number, edit: SetEdit) =>
	unlessCleared(db, userId, {
		madeAt: edit.editedAt,
		isStored: () => hasEdit(db, userId, edit),
		store: () => editSet(db, userId, edit)
	});

/** One transaction, so a clear can't come between the check and the write. */
function unlessCleared<Stored>(
	db: Db,
	userId: number,
	{ madeAt, isStored, store }: { madeAt: string; isStored: () => boolean; store: () => Stored }
): Stored | Cleared {
	return db.transaction(
		() => {
			const clearedAt = workoutsClearedAt(db, userId);
			const isFromBefore = clearedAt !== null && Date.parse(madeAt) <= clearedAt.getTime();
			return isFromBefore && !isStored() ? { clearedAt } : store();
		},
		{ behavior: 'immediate' }
	);
}
