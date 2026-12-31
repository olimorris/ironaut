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

export const exercisesOf = ({ setup, session }: WorkoutInProgress): readonly ExerciseInDay[] =>
	setup.programme.days[session.setupDay].exercises;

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

export const isWorkoutComplete = (workout: WorkoutInProgress, savedSets: readonly WorkoutSet[]) =>
	findCurrentSet(workout, savedSets) === null;
