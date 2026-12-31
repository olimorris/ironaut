/**
 * Weights this close are the same weight. Taking 10% off 100 lb in unrounded kg can land a tiny
 * fraction below 90 lb, which would otherwise skip to the weight under it.
 */
const SAME_WEIGHT_TOLERANCE_KG = 1e-6;

export function isSameWeight(firstKg: number, secondKg: number): boolean {
	return Math.abs(firstKg - secondKg) <= SAME_WEIGHT_TOLERANCE_KG;
}

/** The lightest available weight above `weightKg`, or undefined when there is none. */
export function nextWeightUp(
	weightKg: number,
	availableWeightsKg: readonly number[]
): number | undefined {
	const heavierWeights = availableWeightsKg.filter(
		(availableKg) => availableKg > weightKg && !isSameWeight(availableKg, weightKg)
	);
	return lightestOf(heavierWeights);
}

/** The heaviest available weight that is `weightKg` or less, or undefined when there is none. */
export function heaviestAtOrBelow(
	weightKg: number,
	availableWeightsKg: readonly number[]
): number | undefined {
	const lightEnoughWeights = availableWeightsKg.filter(
		(availableKg) => availableKg < weightKg || isSameWeight(availableKg, weightKg)
	);
	return lightEnoughWeights.length > 0 ? Math.max(...lightEnoughWeights) : undefined;
}

export function lightestOf(weightsKg: readonly number[]): number | undefined {
	return weightsKg.length > 0 ? Math.min(...weightsKg) : undefined;
}
