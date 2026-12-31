import type { Setup } from './schema';

// The one place a setup refers to exercises is each day's list.

/** The ID of every exercise the setup uses. */
export function usedExerciseIds({ programme }: Setup): Set<string> {
	return new Set(
		Object.values(programme.days).flatMap((day) => day.exercises.map(({ exercise }) => exercise))
	);
}

/** A copy of the setup that refers to some exercises by new IDs. `newIds` is keyed by old ID. */
export function replaceExerciseIds(setup: Setup, newIds: ReadonlyMap<string, string>): Setup {
	const copy = structuredClone(setup);
	for (const day of Object.values(copy.programme.days)) {
		for (const entry of day.exercises) {
			entry.exercise = newIds.get(entry.exercise) ?? entry.exercise;
		}
	}
	return copy;
}
