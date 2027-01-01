import type { ExerciseInDay, Setup } from '../schema';
import { changedCopy, checkIndex, findWorkout, moveItem } from './copy';

// Exercises are chosen by their index in the workout, because one can be in it twice.

/**
 * Adds an exercise, last in the workout, with the sets, rep range, failure setting and progression
 * used most in `openedSetup`, and no warm-up. `openedSetup` is the setup as it was before any edits,
 * so there's still an answer when every exercise has been removed.
 */
export function addExercise(
	setup: Setup,
	workoutKey: string,
	exerciseId: string,
	openedSetup: Setup
): Setup {
	const existing = Object.values(openedSetup.programme.days).flatMap((day) => day.exercises);
	const [minReps, maxReps] = mostCommon(existing.map(({ repRange }) => repRange));
	const added: ExerciseInDay = {
		exercise: exerciseId,
		sets: mostCommon(existing.map(({ sets }) => sets)),
		repRange: [minReps, maxReps],
		progression: mostCommon(existing.map(({ progression }) => progression))
	};
	if (mostCommon(existing.map(({ toFailure }) => toFailure ?? false))) {
		added.toFailure = true;
	}

	return changedCopy(setup, (copy) => {
		findWorkout(copy, workoutKey).exercises.push(added);
	});
}

/** Moves an exercise within its workout. */
export function moveExercise(setup: Setup, workoutKey: string, from: number, to: number): Setup {
	return changedCopy(setup, (copy) => moveItem(findWorkout(copy, workoutKey).exercises, from, to));
}

export function removeExercise(setup: Setup, workoutKey: string, index: number): Setup {
	return changedCopy(setup, (copy) => {
		const { exercises } = findWorkout(copy, workoutKey);
		checkIndex(exercises, index);
		exercises.splice(index, 1);
	});
}

export function changeExercise(
	setup: Setup,
	workoutKey: string,
	index: number,
	changes: Partial<Pick<ExerciseInDay, 'sets' | 'repRange' | 'toFailure'>>
): Setup {
	return changedCopy(setup, (copy) => {
		const { exercises } = findWorkout(copy, workoutKey);
		checkIndex(exercises, index);
		Object.assign(exercises[index], structuredClone(changes));
	});
}

/** The value that appears most often. A tie goes to the one that appears first. */
function mostCommon<Value>(values: readonly Value[]): Value {
	const counts = new Map<string, { value: Value; count: number }>();
	for (const value of values) {
		// Compared as JSON, so that two rep ranges with the same numbers count together.
		const json = JSON.stringify(value);
		const count = (counts.get(json)?.count ?? 0) + 1;
		counts.set(json, { value, count });
	}
	// A Map keeps the order that its keys were added in, so the first of a tie wins.
	return [...counts.values()].reduce((most, next) => (next.count > most.count ? next : most)).value;
}
