/** Reads the form that corrects a set, in the browser and on the server. */

import { MAX_WEIGHT_KG } from '#lib/equipment/input.ts';
import { readWorkoutSet, type WorkoutSet } from '#lib/history/index.ts';
import { parseNumber } from '#lib/ui/number.ts';
import { fieldNumber, formatKg, toKg, type WeightUnit } from '#lib/weight.ts';

/** What was typed in the set's fields, as the set to store. `current` is the set before the change. */
export function readTypedSet(
	form: FormData,
	current: WorkoutSet,
	unit: WeightUnit
): { value: WorkoutSet } | { problems: Record<string, string> } {
	const number = (name: string) => parseNumber(String(form.get(name) ?? ''));
	const typedWeight = number('weight');
	// The field shows a rounded number, so an untouched one must not replace the exact weight.
	const isWeightUnchanged = typedWeight === fieldNumber(current.weightKg, unit);
	let weightKg = current.weightKg;
	if (!isWeightUnchanged) {
		weightKg = typedWeight === null ? NaN : toKg(typedWeight, unit);
	}

	const checked = readWorkoutSet({
		...current,
		weightKg,
		fullReps: number('fullReps'),
		partialReps: number('partialReps') ?? 0,
		restPauseReps: number('restPauseReps') ?? 0,
		isWarmup: form.has('isWarmup'),
		reachedFailure: form.has('reachedFailure')
	});
	if ('value' in checked) return checked;

	const { field } = checked.problem;
	const message =
		field === 'weightKg'
			? `Type a weight from 0 to ${formatKg(MAX_WEIGHT_KG, unit)}.`
			: 'Type a whole number, 0 or more.';
	return { problems: { [field]: message } };
}
