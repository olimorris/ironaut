import { eq } from 'drizzle-orm';
import type { Db } from '../db/index.ts';
import { equipment } from '../db/schema.ts';

/**
 * Deletes all the person's equipment, removed pieces too. They get the starting equipment again the
 * next time it's read. Only `src/lib/server/training-data/clear.ts` calls this, in its transaction.
 */
export function deleteAllEquipment(db: Db, userId: number) {
	db.delete(equipment).where(eq(equipment.userId, userId)).run();
}
