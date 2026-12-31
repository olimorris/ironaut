import type { ExerciseInDay, Setup } from '../setup';

// Runs in the browser and on the server. `cases.json` defines the behaviour for every client.

export type WarmupSet = { weight: number; reps: number };

/** Stops binary rounding, such as 70% of 30 giving 20.999999999999996, from dropping a weight. */
const ROUNDING_TOLERANCE = 1e-9;

/**
 * Works out the warm-up sets for an exercise. `targetWeight` and `availableWeights` must use the
 * same unit, and the result uses it too.
 *
 * Returns no sets when the exercise has no warm-up or there are no weights to choose from.
 *
 * @param availableWeights the weights the equipment can be set to, in any order
 */
export function workOutWarmupSets(
	{ warmup }: Pick<ExerciseInDay, 'warmup'>,
	warmups: Setup['warmups'],
	targetWeight: number,
	availableWeights: readonly number[]
): WarmupSet[] {
	// `hasOwn`, so a name such as "constructor" doesn't find an inherited property.
	if (warmup === undefined || !Object.hasOwn(warmups, warmup) || availableWeights.length === 0) {
		return [];
	}
	return warmups[warmup].map(({ percent, reps }) => ({
		weight: roundDownToAvailable((targetWeight * percent) / 100, availableWeights),
		reps
	}));
}

/** The heaviest available weight that isn't above `weight`, or else the lightest one. */
function roundDownToAvailable(weight: number, availableWeights: readonly number[]): number {
	const lowEnough = availableWeights.filter((option) => option <= weight + ROUNDING_TOLERANCE);
	return lowEnough.length > 0 ? Math.max(...lowEnough) : Math.min(...availableWeights);
}
