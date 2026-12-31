import { isSameWeight } from '../rules/available-weights';

/** The weights a piece of equipment can be set to, in kg: evenly spaced, or listed one by one. */
export type Weights =
	{ lowestKg: number; highestKg: number; stepKg: number } | { listKg: readonly number[] };

/** The most weights one piece can have, so that a tiny step can't fill the memory. */
export const MAX_WEIGHT_COUNT = 1000;

/** Allows for a highest weight that binary rounding leaves a fraction short of its last step. */
const ROUNDING_TOLERANCE_KG = 1e-6;

/** Every weight the equipment can be set to, lightest first. */
export function weightsOf({ weights }: { weights: Weights }): number[] {
	if ('listKg' in weights) return [...new Set(weights.listKg)].sort((a, b) => a - b);

	return Array.from({ length: countSteps(weights) }, (_, step) =>
		// Drops binary rounding, so that 0.1 + 2 × 0.1 is 0.3.
		Number((weights.lowestKg + step * weights.stepKg).toFixed(9))
	);
}

/**
 * How many weights a range holds. A highest weight that isn't a whole number of steps above the
 * lowest isn't one of them.
 */
export function countSteps({
	lowestKg,
	highestKg,
	stepKg
}: Extract<Weights, { stepKg: number }>): number {
	return Math.floor((highestKg - lowestKg + ROUNDING_TOLERANCE_KG) / stepKg) + 1;
}

/** The heaviest available weight below `weightKg`, or undefined when there is none. */
export function nextWeightDown(
	weightKg: number,
	availableWeightsKg: readonly number[]
): number | undefined {
	const lighterWeights = availableWeightsKg.filter(
		(availableKg) => availableKg < weightKg && !isSameWeight(availableKg, weightKg)
	);
	return lighterWeights.length > 0 ? Math.max(...lighterWeights) : undefined;
}
