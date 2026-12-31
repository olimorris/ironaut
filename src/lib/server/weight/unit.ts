import { eq } from 'drizzle-orm';
import type { WeightUnit } from '../../weight.ts';
import type { Db } from '../db/index.ts';
import { users } from '../db/schema.ts';

/** What a person sees and types weights in. Weights are stored in kg whatever it is. */
export function weightUnit(db: Db, userId: number): WeightUnit {
	const user = db
		.select({ weightUnit: users.weightUnit })
		.from(users)
		.where(eq(users.id, userId))
		.get();
	return user?.weightUnit ?? 'kg';
}

export function setWeightUnit(db: Db, userId: number, unit: WeightUnit) {
	db.update(users).set({ weightUnit: unit }).where(eq(users.id, userId)).run();
}
