import type { ExerciseInDay } from '../schema';
import { findSupersetRuns, tidySupersets } from '../supersets';
import { checkIndex, moveItem } from './copy';

// Grouping and moving the exercises of one workout. These change the list they're given, so that the
// editor can use them on what's typed, whose exercises aren't a setup's yet. The list has to have
// valid supersets, and it still has them afterwards.

type Grouped = Pick<ExerciseInDay, 'superset'>;

/** One place up (-1) or down (1). */
export type Step = -1 | 1;

/** The places of the exercises in this one's superset, its own included. Undefined if it has none. */
export function findSupersetPlaces(
	exercises: readonly Grouped[],
	index: number
): number[] | undefined {
	// Only the labels are read.
	const runs = findSupersetRuns(exercises as readonly ExerciseInDay[]);
	return runs.find(({ indexes }) => indexes.includes(index))?.indexes;
}

/** Takes the label from any exercise that's no longer in a superset of two or more. */
export function tidyList(exercises: Grouped[]) {
	tidySupersets(exercises as ExerciseInDay[]);
}

/** Makes this exercise and the next, with everything in their supersets, into one superset. */
export function groupWithNext(exercises: Grouped[], index: number) {
	checkIndex(exercises, index);
	checkIndex(exercises, index + 1);
	const places = [
		...(findSupersetPlaces(exercises, index) ?? [index]),
		...(findSupersetPlaces(exercises, index + 1) ?? [index + 1])
	];
	const label =
		exercises[index].superset ?? exercises[index + 1].superset ?? unusedLabel(exercises);
	for (const place of places) {
		exercises[place].superset = label;
	}
}

/**
 * Takes an exercise out of its superset and leaves the others together. One from the middle moves to
 * just after them.
 */
export function takeOutOfSuperset(exercises: Grouped[], index: number) {
	const places = findSupersetPlaces(exercises, index);
	if (!places) return;
	delete exercises[index].superset;
	const [first, last] = [places[0], places.at(-1)!];
	if (index > first && index < last) moveItem(exercises, index, last);
	tidyList(exercises);
}

/** Whether pressing to move an exercise would do anything. */
export function canMoveOnePlace(exercises: readonly Grouped[], index: number, step: Step): boolean {
	const places = findSupersetPlaces(exercises, index);
	// At the edge of a superset, a move takes it out, even at the end of the list.
	if (places && !places.includes(index + step)) return true;
	return index + step >= 0 && index + step < exercises.length;
}

/**
 * Moves an exercise up or down. Within a superset only the order changes. Moving out of a superset
 * takes it out, and leaves it where it is. Moving past a superset goes past all of it.
 */
export function moveOnePlace(exercises: Grouped[], index: number, step: Step) {
	checkIndex(exercises, index);
	const places = findSupersetPlaces(exercises, index);
	if (places && !places.includes(index + step)) {
		delete exercises[index].superset;
	} else {
		checkIndex(exercises, index + step);
		const passed = places ? undefined : findSupersetPlaces(exercises, index + step);
		const farEnd = step < 0 ? passed?.[0] : passed?.at(-1);
		moveItem(exercises, index, farEnd ?? index + step);
	}
	tidyList(exercises);
}

function unusedLabel(exercises: readonly Grouped[]): string {
	const used = new Set(exercises.map(({ superset }) => superset));
	let number = 1;
	while (used.has(String(number))) number++;
	return String(number);
}
