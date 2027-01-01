// What was done last time, to show beside each set.

import type { SessionWithSets, WorkoutSet } from '#lib/history/index.ts';

export interface LastSets {
	/** Working and to-failure sets, in the order done. */
	working: WorkoutSet[];
	warmups: WorkoutSet[];
}

/**
 * The sets of an exercise on a piece of equipment, from the latest workout that had a working set of
 * it. A workout with only warm-ups is passed over. Both lists are empty if there's no such workout.
 *
 * @param pastSessions those before this workout, oldest first
 */
export function findLastSets(
	pastSessions: readonly SessionWithSets[],
	exerciseId: string,
	equipmentId: string
): LastSets {
	const isSameLift = (set: WorkoutSet) =>
		set.exercise === exerciseId && set.equipment === equipmentId;
	const session = pastSessions.findLast(({ sets }) =>
		sets.some((set) => isSameLift(set) && !set.isWarmup)
	);
	const sets = session?.sets.filter(isSameLift) ?? [];
	return {
		working: sets.filter((set) => !set.isWarmup),
		warmups: sets.filter((set) => set.isWarmup)
	};
}
