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

/** The day being trained, as the workout's setup calls it. An unplanned workout's key is its name. */
export function dayNameOf({ setup, session }: WorkoutInProgress): string {
	const { days } = setup.programme;
	return Object.hasOwn(days, session.setupDay) ? days[session.setupDay].name : session.setupDay;
}

/**
 * For a workout that's done in order. The day's exercises, with any swaps made for this workout. A swapped-in exercise takes over the
 * sets, rep range and rules of the one it replaces, and the sets already done there still count.
 */
export function exercisesOf(workout: WorkoutInProgress): readonly ExerciseInDay[] {
	const { setup, session, swappedInExerciseIds } = workout;
	const { days } = setup.programme;
	if (!Object.hasOwn(days, session.setupDay)) return [];
	return days[session.setupDay].exercises.map((programmed, index) => ({
		...programmed,
		exercise: swappedInExerciseIds[index + 1] ?? programmed.exercise
	}));
}

/** The programmed sets that haven't been done, in the order they're done. */
export function findSetsLeft(
	workout: WorkoutInProgress,
	savedSets: readonly WorkoutSet[]
): CurrentSet[] {
	return exercisesOf(workout).flatMap((exercise, index) => {
		const position = index + 1;
		const doneCount = savedSets.filter((set) => set.position === position && !set.isWarmup).length;
		const leftCount = Math.max(exercise.sets - doneCount, 0);
		return Array.from({ length: leftCount }, (_, set) => ({
			exercise,
			position,
			setNumber: doneCount + set + 1
		}));
	});
}

/**
 * Worked out from the sets saved in the workout, so it's the same after a reload. Null once every
 * programmed set is done.
 */
export const findCurrentSet = (
	workout: WorkoutInProgress,
	savedSets: readonly WorkoutSet[]
): CurrentSet | null => findSetsLeft(workout, savedSets)[0] ?? null;

/** How many programmed sets haven't been done. */
export function countSetsLeft(workout: WorkoutInProgress, savedSets: readonly WorkoutSet[]) {
	const programmedCount = exercisesOf(workout).reduce((sum, { sets }) => sum + sets, 0);
	return programmedCount - savedSets.filter((set) => !set.isWarmup).length;
}

/** Whether its last set ends it. A workout in any order ends only when the person finishes it. */
export const isWorkoutComplete = (workout: WorkoutInProgress, savedSets: readonly WorkoutSet[]) =>
	workout.exercises === undefined && findCurrentSet(workout, savedSets) === null;
