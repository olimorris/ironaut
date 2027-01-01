// Reading what people fill in for a set, and saying what's wrong with it. Both kinds of workout use it.

import { MAX_WEIGHT_KG } from '#lib/equipment/index.ts';
import { fieldNumber, formatKg, toKg, type WeightUnit } from '#lib/weight.ts';

/**
 * The kg for a weight in the person's unit. A field shows a rounded number, so one that matches a
 * weight in `knownKg`, such as the target, means exactly that weight (docs/adr/0018).
 */
export function readTypedWeight(
	weight: number | null,
	knownKg: readonly number[],
	unit: WeightUnit
): number | null {
	if (weight === null) return null;
	return knownKg.find((weightKg) => fieldNumber(weightKg, unit) === weight) ?? toKg(weight, unit);
}

/** What to say when `readWorkoutSet` finds a problem with this field. */
export function describeSetProblem(field: string, unit: WeightUnit): string {
	switch (field) {
		case 'weightKg':
			return weightProblem(unit);
		case 'fullReps':
			return 'Enter your reps as a whole number, 0 or more.';
		case 'partialReps':
			return 'Enter your partials as a whole number, 0 or more.';
		case 'restPauseReps':
			return 'Enter your rest-pause reps as a whole number, 0 or more.';
		default:
			return "This set can't be saved. Reload the page, then try again.";
	}
}

export const weightProblem = (unit: WeightUnit) =>
	`Enter a weight from 0 to ${formatKg(MAX_WEIGHT_KG, unit)}.`;
