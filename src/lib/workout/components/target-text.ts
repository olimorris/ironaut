import { fillMessage } from '#lib/voice/index.ts';
import { formatConverted } from '#lib/weight.ts';
import type { WorkoutValues } from './types.ts';

export const NO_WEIGHT_YET = 'Enter a starting weight';

/** For a weight that's already in the person's unit, as all of `WorkoutValues` are. */
export const formatWeight = (weight: number, unit: WorkoutValues['unit']) =>
	formatConverted(weight, unit);

/** The target in the setup's words. Plain text, so show it as text and never as HTML. */
export function targetText(
	wording: string | undefined,
	weight: number | null,
	{ aimReps, exercise, unit }: Pick<WorkoutValues, 'aimReps' | 'exercise' | 'unit'>
): string {
	const words = wording?.trim() || '{weight} x {aimReps}';
	if (weight === null && words.includes('{weight}')) {
		return NO_WEIGHT_YET;
	}
	if (aimReps === null && words.includes('{aimReps}')) {
		return weight === null ? NO_WEIGHT_YET : formatWeight(weight, unit);
	}

	// `fillMessage` converts from kg and this weight is already in the person's unit, so it's filled
	// in first. That leaves `weightKg` unused, and `aimReps` too when it's null.
	const withWeight =
		weight === null ? words : words.replaceAll('{weight}', formatWeight(weight, unit));
	return fillMessage(withWeight, { weightKg: 0, aimReps: aimReps ?? 0, exercise }, unit);
}
