import { eq } from 'drizzle-orm';
import type { Db } from '../db/index.ts';
import { workoutSessions } from '../db/schema.ts';

/** The key of every workout in the person's history, including workouts since removed. */
export function usedWorkoutKeys(db: Db, userId: number): ReadonlySet<string> {
	const rows = db
		.selectDistinct({ setupDay: workoutSessions.setupDay })
		.from(workoutSessions)
		.where(eq(workoutSessions.userId, userId))
		.all();
	return new Set(rows.map(({ setupDay }) => setupDay));
}
