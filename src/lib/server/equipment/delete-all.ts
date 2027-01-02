import { eq } from 'drizzle-orm';
import type { Db } from '../db/index.ts';
import { equipment, users } from '../db/schema.ts';

/**
 * Deletes all the person's equipment, removed pieces too, and the plates they entered. They get the
 * starting equipment again the next time it's read, and the default plates. Only
 * `src/lib/server/training-data/clear.ts` calls this, in its transaction.
 */
export function deleteAllEquipment(db: Db, userId: number) {
	db.delete(equipment).where(eq(equipment.userId, userId)).run();
	db.update(users).set({ platesKg: null }).where(eq(users.id, userId)).run();
}
