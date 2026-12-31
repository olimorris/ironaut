import { weightsOf, type Equipment } from '#lib/equipment/index.ts';
import type { EquipmentType } from '#lib/exercises/index.ts';
import type { SessionWithSets } from '#lib/history/index.ts';

/** What a set records when the person has nothing of the exercise's type. History needs a value. */
const NO_EQUIPMENT_ID = 'none';

export interface EquipmentInUse {
	id: string;
	/** Empty when the person has nothing of the right type. They can still type any weight. */
	weightsKg: number[];
}

/**
 * A setup doesn't name equipment, so this is what the person picked in this workout, or else what
 * they last used for the exercise, or else their first piece of the right type.
 *
 * @param history oldest first
 */
export function pickEquipment(
	exercise: { id: string; equipment?: EquipmentType },
	owned: readonly Equipment[],
	history: readonly SessionWithSets[],
	pickedId?: string
): EquipmentInUse {
	const lastSet = history
		.flatMap(({ sets }) => sets)
		.findLast((set) => set.exercise === exercise.id);
	const piece =
		owned.find(({ id }) => id === pickedId) ??
		owned.find(({ id }) => id === lastSet?.equipment) ??
		owned.find(({ type }) => type === exercise.equipment);
	return piece
		? { id: piece.id, weightsKg: weightsOf(piece) }
		: { id: NO_EQUIPMENT_ID, weightsKg: [] };
}
