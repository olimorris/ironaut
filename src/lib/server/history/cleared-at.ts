import { eq } from 'drizzle-orm';
import type { Db } from '../db/index.ts';
import { users } from '../db/schema.ts';

/** When the person last deleted all their workouts. Null if they never have. */
export function workoutsClearedAt(db: Db, userId: number): Date | null {
	const user = db
		.select({ clearedAt: users.workoutsClearedAt })
		.from(users)
		.where(eq(users.id, userId))
		.get();
	return user?.clearedAt ?? null;
}
