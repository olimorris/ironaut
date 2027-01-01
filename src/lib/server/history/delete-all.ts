import { eq } from 'drizzle-orm';
import type { Db } from '../db/index.ts';
import { users, workoutSessions, workoutSets, workoutSetVersions } from '../db/schema.ts';
import { workoutsClearedAt } from './cleared-at.ts';

/**
 * Deletes all the person's history, and notes when, so that their devices can't send it again. Only
 * `src/lib/server/training-data/clear.ts` calls this, in its transaction.
 */
export function deleteAllHistory(db: Db, userId: number) {
	// In this order, because versions point at sets, and sets at sessions.
	for (const table of [workoutSetVersions, workoutSets, workoutSessions]) {
		db.delete(table).where(eq(table.userId, userId)).run();
	}
	// Never earlier than the last clear, even if the server's clock has gone back since.
	const lastClearedAt = workoutsClearedAt(db, userId)?.getTime() ?? 0;
	const clearedAt = new Date(Math.max(Date.now(), lastClearedAt));
	db.update(users).set({ workoutsClearedAt: clearedAt }).where(eq(users.id, userId)).run();
}
