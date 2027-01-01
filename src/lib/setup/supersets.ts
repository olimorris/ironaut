import type { ExerciseInDay } from './schema';

// A superset is two or more neighbouring exercises in a day with the same `superset` label.

/** Neighbours with the same label. In a setup that isn't valid, one can be alone. */
export interface SupersetRun {
	label: string;
	/** The places of its exercises in the day, in order. */
	indexes: number[];
}

export function findSupersetRuns(exercises: readonly ExerciseInDay[]): SupersetRun[] {
	const runs: SupersetRun[] = [];
	exercises.forEach(({ superset }, index) => {
		if (superset === undefined) return;
		if (index > 0 && exercises[index - 1].superset === superset) {
			runs.at(-1)!.indexes.push(index);
		} else {
			runs.push({ label: superset, indexes: [index] });
		}
	});
	return runs;
}

/** The places in the day of the other exercises in this one's superset. Empty if it has none. */
export function findSupersetPartners(exercises: readonly ExerciseInDay[], index: number): number[] {
	const ownRun = findSupersetRuns(exercises).find(({ indexes }) => indexes.includes(index));
	return ownRun ? ownRun.indexes.filter((other) => other !== index) : [];
}

/**
 * Changes the list so that every superset in it is valid. The longest run of two or more keeps its
 * label, the first if tied, and every other exercise with that label loses it.
 */
export function tidySupersets(exercises: ExerciseInDay[]) {
	const runs = findSupersetRuns(exercises);
	const keptRuns = new Map<string, SupersetRun>();
	for (const run of runs) {
		const longestSoFar = keptRuns.get(run.label)?.indexes.length ?? 1;
		if (run.indexes.length > longestSoFar) keptRuns.set(run.label, run);
	}

	const brokenRuns = runs.filter((run) => keptRuns.get(run.label) !== run);
	for (const index of brokenRuns.flatMap(({ indexes }) => indexes)) {
		delete exercises[index].superset;
	}
}
