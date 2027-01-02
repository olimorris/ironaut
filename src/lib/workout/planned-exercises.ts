// The exercises and sets of a workout that can be done in any order: what they start as, and how they
// fit with the sets that are saved.

import type { WorkoutSet } from '#lib/history/index.ts';
import { addExercise } from '#lib/setup/edit/index.ts';
import type { ExerciseInDay, Setup, WarmupStep } from '#lib/setup/index.ts';
import type { PlannedExercise, PlannedSet, SetType, WorkoutInProgress } from './storage.ts';

/** Every exercise of a day, in order. */
export const planDay = (setup: Setup, dayKey: string): PlannedExercise[] =>
	setup.programme.days[dayKey].exercises.map((programmed, index) =>
		planExercise(setup, programmed, index + 1)
	);

/** An exercise with its warm-up sets and then its working sets. */
export function planExercise(
	setup: Setup,
	programmed: ExerciseInDay,
	position: number
): PlannedExercise {
	const warmupSets = warmupStepsOf(setup, programmed).map((_, warmupStep): PlannedSet => ({
		id: crypto.randomUUID(),
		type: 'warmup',
		warmupStep
	}));
	const workingSets = Array.from({ length: programmed.sets }, () => newWorkingSet(programmed));
	return {
		position,
		exercise: programmed.exercise,
		programmed,
		sets: [...warmupSets, ...workingSets]
	};
}

export const newWorkingSet = ({ toFailure }: ExerciseInDay): PlannedSet => ({
	id: crypto.randomUUID(),
	type: toFailure ? 'toFailure' : 'working'
});

export function warmupStepsOf(
	{ warmups }: Setup,
	{ warmup }: ExerciseInDay
): readonly WarmupStep[] {
	// `hasOwn`, so a name such as "constructor" doesn't find an inherited property.
	return warmup !== undefined && Object.hasOwn(warmups, warmup) ? warmups[warmup] : [];
}

/**
 * The setup's entry for an exercise, from the day being trained first and then the others. One that
 * isn't in the setup gets what it would if it were added to it. It's never in a superset, because only
 * the day's own exercises are.
 */
export function findProgrammed(setup: Setup, setupDay: string, exerciseId: string): ExerciseInDay {
	const { days } = setup.programme;
	const trainedDay = Object.hasOwn(days, setupDay) ? [days[setupDay]] : [];
	const entry = [...trainedDay, ...Object.values(days)]
		.flatMap(({ exercises }) => exercises)
		.find(({ exercise }) => exercise === exerciseId);
	if (entry) {
		const alone = { ...entry };
		delete alone.superset;
		return alone;
	}

	// Any day will do, because what an added exercise gets comes from the whole setup.
	const [anyDay] = Object.keys(days);
	return addExercise(setup, anyDay, exerciseId, setup).programme.days[anyDay].exercises.at(-1)!;
}

export function typeOfSavedSet({ isWarmup, reachedFailure }: WorkoutSet): SetType {
	if (isWarmup) return 'warmup';
	return reachedFailure ? 'toFailure' : 'working';
}

export const savedFieldsOfType = (type: SetType) => ({
	isWarmup: type === 'warmup',
	reachedFailure: type === 'toFailure'
});

/**
 * The workout's exercises in the order on screen, with every saved set listed under the exercise it was done with.
 * A set is saved before the change to the workout that led to it may have been, such as adding the set
 * or swapping the exercise. If the page closed in between, the workout is missing that change.
 */
export function exercisesWithSavedSets(
	{ exercises = [], setup, session }: WorkoutInProgress,
	savedSets: readonly WorkoutSet[]
): PlannedExercise[] {
	return savedSets.reduce<PlannedExercise[]>(
		(listed, saved) => {
			const isItsExercise = ({ position, exercise }: PlannedExercise) =>
				position === saved.position && exercise === saved.exercise;
			const isItsSet = ({ id }: PlannedSet) => id === saved.id;
			const holder = listed.find(({ sets }) => sets.some(isItsSet));
			if (holder && isItsExercise(holder)) return listed;

			const plannedSet = holder?.sets.find(isItsSet) ?? {
				id: saved.id,
				type: typeOfSavedSet(saved)
			};
			const others = listed.map((exercise) =>
				exercise === holder
					? { ...exercise, sets: exercise.sets.filter((set) => !isItsSet(set)) }
					: exercise
			);
			const samePlace = listed.find(({ position }) => position === saved.position);
			return addSetsTo(others, {
				position: saved.position,
				exercise: saved.exercise,
				programmed:
					samePlace?.programmed ?? findProgrammed(setup, session.setupDay, saved.exercise),
				sets: [plannedSet]
			});
		},
		[...exercises]
	);
}

/**
 * Adds the exercise after the others at its place, or only its sets if that place already has the same
 * exercise. The list is in the order on screen, which the person can change, so it's never sorted.
 */
export function addSetsTo(
	exercises: readonly PlannedExercise[],
	added: PlannedExercise
): PlannedExercise[] {
	const isSame = ({ position, exercise }: PlannedExercise) =>
		position === added.position && exercise === added.exercise;
	if (exercises.some(isSame)) {
		return exercises.map((exercise) =>
			isSame(exercise) ? { ...exercise, sets: [...exercise.sets, ...added.sets] } : exercise
		);
	}
	const lastAtPlace = exercises.findLastIndex(({ position }) => position === added.position);
	if (lastAtPlace >= 0) return exercises.toSpliced(lastAtPlace + 1, 0, added);
	const later = exercises.findIndex(({ position }) => position > added.position);
	return exercises.toSpliced(later >= 0 ? later : exercises.length, 0, added);
}
