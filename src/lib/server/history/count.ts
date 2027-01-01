import { and, countDistinct, count, eq } from 'drizzle-orm';
import type { Db } from '../db/index.ts';
import { workoutSets } from '../db/schema.ts';

/** As History shows them: without removed sets, or workouts that have no others. */
export function countHistory(db: Db, userId: number): { workouts: number; sets: number } {
	return db
		.select({ workouts: countDistinct(workoutSets.sessionId), sets: count() })
		.from(workoutSets)
		.where(and(eq(workoutSets.userId, userId), eq(workoutSets.isRemoved, false)))
		.get()!;
}
