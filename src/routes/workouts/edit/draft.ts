// What's typed in the editor, and the setup it makes when it's saved.

import {
	addExercise,
	addWorkout,
	arrangeExercises,
	changeExercise,
	renameWorkout
} from '#lib/setup/edit/index.ts';
import type { Setup } from '#lib/setup/index.ts';

export interface DraftExercise {
	/** Tells the rows apart, because a workout can have the same exercise twice. */
	id: number;
	/** Its place in the workout as opened. Null if it has been added since. */
	openedIndex: number | null;
	exerciseId: string;
	/** A null is a field that's blank or unreadable. */
	sets: number | null;
	minReps: number | null;
	maxReps: number | null;
	toFailure: boolean;
}

export interface Draft {
	name: string;
	exercises: DraftExercise[];
}

/** `workoutKey` is null for a new workout. */
export function openDraft(opened: Setup, workoutKey: string | null): Draft {
	if (workoutKey === null) return { name: '', exercises: [] };
	const { name, exercises } = opened.programme.days[workoutKey];
	return {
		name,
		exercises: exercises.map(({ exercise, sets, repRange, toFailure }, index) => ({
			id: index,
			openedIndex: index,
			exerciseId: exercise,
			sets,
			minReps: repRange[0],
			maxReps: repRange[1],
			toFailure: toFailure ?? false
		}))
	};
}

/** An exercise that has just been picked, with the sets and reps it will be saved with. */
export function newDraftExercise(opened: Setup, exerciseId: string, id: number): DraftExercise {
	// Any workout will do: what an added exercise starts with comes from the whole setup.
	const [anyKey] = Object.keys(opened.programme.days);
	const added = addExercise(opened, anyKey, exerciseId, opened).programme.days[anyKey];
	const { sets, repRange, toFailure } = added.exercises.at(-1)!;
	return {
		id,
		openedIndex: null,
		exerciseId,
		sets,
		minReps: repRange[0],
		maxReps: repRange[1],
		toFailure: toFailure ?? false
	};
}

const isWholeFromOne = (value: number | null) =>
	value !== null && Number.isSafeInteger(value) && value >= 1;

/** What has to be fixed before the draft can be saved, as whole sentences. */
export function findDraftProblems(
	{ name, exercises }: Draft,
	nameOfExercise: (exerciseId: string) => string
): string[] {
	const problems: string[] = [];
	if (name.trim() === '') problems.push('Give the workout a name.');
	if (exercises.length === 0) problems.push('Add at least one exercise.');
	for (const { exerciseId, sets, minReps, maxReps } of exercises) {
		const exercise = nameOfExercise(exerciseId);
		if (!isWholeFromOne(sets)) {
			problems.push(`${exercise}: sets must be a whole number of 1 or more.`);
		}
		if (!isWholeFromOne(minReps) || !isWholeFromOne(maxReps)) {
			problems.push(`${exercise}: reps must be whole numbers of 1 or more.`);
		} else if (minReps! > maxReps!) {
			problems.push(`${exercise}: the fewest reps can't be more than the most reps.`);
		}
	}
	return problems;
}

/**
 * The setup with the draft in it. Only what differs from `opened` is changed, so that everything
 * else stays exactly as it was. The draft must have no problems.
 */
export function buildSetup(
	opened: Setup,
	workoutKey: string | null,
	{ name, exercises }: Draft,
	usedWorkoutKeys: ReadonlySet<string>
): Setup {
	let setup = opened;
	let key: string;
	if (workoutKey === null) {
		({ setup, workoutKey: key } = addWorkout(opened, name.trim(), opened, usedWorkoutKeys));
	} else {
		key = workoutKey;
		if (name !== opened.programme.days[key].name) setup = renameWorkout(setup, key, name.trim());
	}

	// Each added exercise goes last, so those that were opened keep their places until all are arranged.
	const indexesInOrder = exercises.map(({ openedIndex, exerciseId }) => {
		if (openedIndex !== null) return openedIndex;
		setup = addExercise(setup, key, exerciseId, opened);
		return setup.programme.days[key].exercises.length - 1;
	});
	setup = arrangeExercises(setup, key, indexesInOrder);

	exercises.forEach((exercise, index) => {
		const current = setup.programme.days[key].exercises[index];
		const changes: Parameters<typeof changeExercise>[3] = {};
		const [minReps, maxReps] = [exercise.minReps!, exercise.maxReps!];
		if (exercise.sets !== current.sets) changes.sets = exercise.sets!;
		if (minReps !== current.repRange[0] || maxReps !== current.repRange[1]) {
			changes.repRange = [minReps, maxReps];
		}
		if (exercise.toFailure !== (current.toFailure ?? false)) changes.toFailure = exercise.toFailure;
		if (Object.keys(changes).length > 0) setup = changeExercise(setup, key, index, changes);
	});
	return setup;
}
