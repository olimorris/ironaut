import { eq } from 'drizzle-orm';
import type { Db } from '../db/index.ts';
import { customExercises } from '../db/schema.ts';

/**
 * Deletes every exercise the person added. Only `src/lib/server/training-data/clear.ts` calls this, in
 * its transaction.
 */
export function deleteAllCustomExercises(db: Db, userId: number) {
	db.delete(customExercises).where(eq(customExercises.userId, userId)).run();
}
