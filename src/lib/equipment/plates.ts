/**
 * The plates for one side of the bar, heaviest first. An empty list means the bar alone is the weight,
 * which isn't the same as `cannotBeMade`.
 */
export type PlatesPerSide = { platesPerSideKg: number[] } | { cannotBeMade: true };

/**
 * Sums are done in whole numbers of this, so that they're exact. Any multiple of 0.01 lb is a whole
 * number of it, and so is any kg weight people type.
 */
const UNITS_PER_KG = 1e10;

/** Allows for binary rounding in the weight, as `isSameWeight` does. */
const TOLERANCE_UNITS = 1e-6 * UNITS_PER_KG;

/**
 * Stops the search when kg and lb plates are mixed with tiny ones and a huge weight, which has too many
 * combinations to try. Any one person's real weights need far fewer.
 */
const MAX_TRIES = 5_000_000;

/** Plate sizes as they're stored: heaviest first, with none twice. */
export const sortPlates = (platesKg: readonly number[]): number[] =>
	[...new Set(platesKg)].sort((a, b) => b - a);

/**
 * Works out which plates go on each side of the bar, using any number of each size. When several
 * combinations make the weight, it picks the one with the heaviest plate first, then the next heaviest.
 */
export function platesPerSide({
	weightKg,
	barKg,
	platesKg
}: {
	weightKg: number;
	barKg: number;
	/** The sizes the person has, in any order. */
	platesKg: readonly number[];
}): PlatesPerSide {
	const plates = sortPlates(platesKg)
		.map((kg) => ({ kg, units: Math.round(kg * UNITS_PER_KG) }))
		.filter(({ units }) => units > 0);

	const taken: number[] = [];
	let remaining = Math.round(((weightKg - barKg) / 2) * UNITS_PER_KG);
	if (!(remaining >= -TOLERANCE_UNITS)) return { cannotBeMade: true };

	/** What was left to make up when no plates could do it, so that it isn't tried again. */
	const deadEnds = new Set<number>();
	// The plate to try next. Heavier ones needn't be tried again after it: if one could still be added,
	// it would have worked before this one was.
	let next = 0;

	for (let tries = 0; tries < MAX_TRIES; tries++) {
		if (Math.abs(remaining) <= TOLERANCE_UNITS) {
			return { platesPerSideKg: taken.map((index) => plates[index].kg) };
		}

		if (next < plates.length) {
			const left = remaining - plates[next].units;
			if (left >= -TOLERANCE_UNITS && !deadEnds.has(left)) {
				taken.push(next);
				remaining = left;
			} else {
				next++;
			}
			continue;
		}

		// No plate fits, so take the last one off and try a lighter one in its place.
		deadEnds.add(remaining);
		const last = taken.pop();
		if (last === undefined) return { cannotBeMade: true };
		remaining += plates[last].units;
		next = last + 1;
	}
	return { cannotBeMade: true };
}
