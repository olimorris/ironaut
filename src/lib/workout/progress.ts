import type { WorkoutSet } from '#lib/history/index.ts';
import type { ExerciseInDay } from '#lib/setup/index.ts';
import type { WorkoutInProgress } from './storage.ts';

/** The set to do now. */
export interface CurrentSet {
	exercise: ExerciseInDay;
	/** The exercise's place in the workout, from 1. */
	position: number;
	/** Which of the exercise's sets it is, from 1. */
	setNumber: number;
}

/**
 * The day's exercises, with any swaps made for this workout. A swapped-in exercise takes over the
 * sets, rep range and rules of the one it replaces, and the sets already done there still count.
 */
export function exercisesOf(workout: WorkoutInProgress): readonly ExerciseInDay[] {
	const { setup, session, swappedInExerciseIds } = workout;
	return setup.programme.days[session.setupDay].exercises.map((programmed, index) => ({
		...programmed,
		exercise: swappedInExerciseIds[index + 1] ?? programmed.exercise
	}));
}

/**
 * Worked out from the sets saved in the workout, so it's the same after a reload. Null once every
 * programmed set is done.
 */
export function findCurrentSet(
	workout: WorkoutInProgress,
	savedSets: readonly WorkoutSet[]
): CurrentSet | null {
	for (const [index, exercise] of exercisesOf(workout).entries()) {
		const position = index + 1;
		const doneCount = savedSets.filter((set) => set.position === position && !set.isWarmup).length;
		if (doneCount < exercise.sets) return { exercise, position, setNumber: doneCount + 1 };
	}
	return null;
}

/** How many programmed sets haven't been done. */
export function countSetsLeft(workout: WorkoutInProgress, savedSets: readonly WorkoutSet[]) {
	const programmedCount = exercisesOf(workout).reduce((sum, { sets }) => sum + sets, 0);
	return programmedCount - savedSets.filter((set) => !set.isWarmup).length;
}

export const isWorkoutComplete = (workout: WorkoutInProgress, savedSets: readonly WorkoutSet[]) =>
	findCurrentSet(workout, savedSets) === null;
