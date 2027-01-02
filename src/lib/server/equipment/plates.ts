import { eq } from 'drizzle-orm';
import { DEFAULT_PLATES_KG, sortPlates } from '../../equipment/index.ts';
import type { Db } from '../db/index.ts';
import { users } from '../db/schema.ts';

/** The sizes of plate a person has, heaviest first, or the defaults if they haven't entered any. */
export function readPlates(db: Db, userId: number): readonly number[] {
	const user = db
		.select({ platesKg: users.platesKg })
		.from(users)
		.where(eq(users.id, userId))
		.get();
	return user?.platesKg ?? DEFAULT_PLATES_KG;
}

export function savePlates(db: Db, userId: number, platesKg: readonly number[]) {
	db.update(users)
		.set({ platesKg: sortPlates(platesKg) })
		.where(eq(users.id, userId))
		.run();
}
