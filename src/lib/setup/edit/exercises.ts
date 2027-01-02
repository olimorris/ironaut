import type { ExerciseInDay, Setup } from '../schema';
import { tidySupersets } from '../supersets';
import { changedCopy, checkIndex, findWorkout, moveItem } from './copy';

// Exercises are chosen by their index in the workout, because one can be in it twice.

/**
 * Adds an exercise, last in the workout, with the sets, rep range, failure setting and progression
 * used most in `openedSetup`, and nothing optional such as a warm-up or note. `openedSetup` is the setup as it was before any edits,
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

/**
 * Gives the workout these entries, in this order. A list of rests is cut short or repeated to match
 * its sets, and supersets that are left in pieces are tidied.
 */
export function setExercises(
	setup: Setup,
	workoutKey: string,
	exercises: readonly ExerciseInDay[]
): Setup {
	return changedCopy(setup, (copy) => {
		const workout = findWorkout(copy, workoutKey);
		workout.exercises = structuredClone([...exercises]);
		for (const exercise of workout.exercises) {
			if (Array.isArray(exercise.restSeconds)) {
				exercise.restSeconds = resizeRests(exercise.restSeconds, exercise.sets);
			}
		}
		tidySupersets(workout.exercises);
	});
}

/** Moves an exercise within its workout. To move several, use `arrangeExercises`. */
export function moveExercise(setup: Setup, workoutKey: string, from: number, to: number): Setup {
	return changedCopy(setup, (copy) => {
		const { exercises } = findWorkout(copy, workoutKey);
		moveItem(exercises, from, to);
		tidySupersets(exercises);
	});
}

/**
 * Puts the exercises at these indexes in this order, and removes the rest. Each index can be listed
 * once. Supersets are tidied only once the order is final, so one that's whole at the end survives,
 * even if moving its exercises one at a time would have split it.
 */
export function arrangeExercises(
	setup: Setup,
	workoutKey: string,
	indexesInOrder: readonly number[]
): Setup {
	return changedCopy(setup, (copy) => {
		const workout = findWorkout(copy, workoutKey);
		const arranged = indexesInOrder.map((index) => {
			checkIndex(workout.exercises, index);
			return workout.exercises[index];
		});
		tidySupersets(arranged);
		workout.exercises = arranged;
	});
}

export function removeExercise(setup: Setup, workoutKey: string, index: number): Setup {
	return changedCopy(setup, (copy) => {
		const { exercises } = findWorkout(copy, workoutKey);
		checkIndex(exercises, index);
		exercises.splice(index, 1);
		tidySupersets(exercises);
	});
}

/**
 * A `note` or `restSeconds` given as undefined is removed. If `sets` changes, a list of rests is cut
 * short or has its last rest repeated to match.
 */
export function changeExercise(
	setup: Setup,
	workoutKey: string,
	index: number,
	changes: Partial<Pick<ExerciseInDay, 'sets' | 'repRange' | 'toFailure' | 'note' | 'restSeconds'>>
): Setup {
	return changedCopy(setup, (copy) => {
		const { exercises } = findWorkout(copy, workoutKey);
		checkIndex(exercises, index);
		const exercise = exercises[index];
		Object.assign(exercise, structuredClone(changes));
		for (const field of ['note', 'restSeconds'] as const) {
			if (exercise[field] === undefined) delete exercise[field];
		}
		if (Array.isArray(exercise.restSeconds)) {
			exercise.restSeconds = resizeRests(exercise.restSeconds, exercise.sets);
		}
	});
}

/**
 * Gives each exercise in the workout this superset label, in order, where undefined is none. They're
 * set all at once, and then tidied, so that no superset is lost part of the way through.
 */
export function setSupersets(
	setup: Setup,
	workoutKey: string,
	labels: readonly (string | undefined)[]
): Setup {
	return changedCopy(setup, (copy) => {
		const { exercises } = findWorkout(copy, workoutKey);
		exercises.forEach((exercise, index) => {
			const label = labels[index];
			if (label === undefined) delete exercise.superset;
			else exercise.superset = label;
		});
		tidySupersets(exercises);
	});
}

function resizeRests(rests: readonly number[], sets: number): number[] {
	const lastRest = rests[rests.length - 1];
	return Array.from({ length: sets }, (_, index) => rests[index] ?? lastRest);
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
