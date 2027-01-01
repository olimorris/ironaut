import type { Equipment } from '../../equipment/index.ts';
import type { Db } from '../db/index.ts';
import type { UsableExercise } from '../exercises/index.ts';
import { readHistory } from '../history/index.ts';

/** What the app stores as a set's equipment when the person has none of the right type. */
export const NO_EQUIPMENT = 'none';

/**
 * The ID of the equipment the app would pick for an exercise, so that workouts added in other ways
 * are compared with those done in the app. `pieces` is what `listEquipment` returns.
 */
export function usualEquipment(
	db: Db,
	userId: number,
	exercise: UsableExercise,
	pieces: readonly Equipment[]
): string {
	const lastSet = readHistory(db, userId, { exercise: exercise.id }).at(-1)?.sets.at(-1);
	const lastUsed = pieces.find(({ id }) => id === lastSet?.equipment);
	const firstOfType = pieces.find(({ type }) => type === exercise.equipment);
	return (lastUsed ?? firstOfType)?.id ?? NO_EQUIPMENT;
}
