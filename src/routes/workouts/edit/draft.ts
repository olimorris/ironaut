// What's typed in the editor, and the setup it makes when it's saved.

import {
	addExercise,
	addWorkout,
	arrangeExercises,
	changeExercise,
	renameWorkout,
	setSupersets
} from '#lib/setup/edit/index.ts';
import type { ExerciseInDay, Setup } from '#lib/setup/index.ts';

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
	/** Blank for no note. */
	note: string;
	/** Whether each set has a rest time of its own. */
	restsEachSet: boolean;
	/** The rest time for every set, as typed. Blank for none. */
	rest: string;
	/**
	 * The rest time after each set, as typed. It can be longer or shorter than `sets`, so that
	 * retyping the number of sets doesn't lose any. `readSetRests` gives one for each set.
	 */
	setRests: string[];
	/** Left out for an exercise that isn't in a superset. */
	superset?: string;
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
		exercises: exercises.map((exercise, index) => ({
			id: index,
			openedIndex: index,
			exerciseId: exercise.exercise,
			sets: exercise.sets,
			minReps: exercise.repRange[0],
			maxReps: exercise.repRange[1],
			toFailure: exercise.toFailure ?? false,
			note: exercise.note ?? '',
			...openRests(exercise.restSeconds),
			...(exercise.superset === undefined ? {} : { superset: exercise.superset })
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
		toFailure: toFailure ?? false,
		note: '',
		...openRests(undefined)
	};
}

function openRests(
	restSeconds: ExerciseInDay['restSeconds']
): Pick<DraftExercise, 'restsEachSet' | 'rest' | 'setRests'> {
	const setRests = restSeconds === undefined ? [] : [restSeconds].flat().map(String);
	return { restsEachSet: Array.isArray(restSeconds), rest: setRests[0] ?? '', setRests };
}

/** A workout with more sets than this gets no more fields, and the rest copy the last one shown. */
export const MOST_REST_FIELDS = 100;

const isWholeFromOne = (value: number | null) =>
	value !== null && Number.isSafeInteger(value) && value >= 1;

/**
 * The rest time typed for each set. An added set has the last one's. While the number of sets can't
 * be read, these are all the ones that have been typed.
 */
export function readSetRests({ sets, setRests }: DraftExercise): string[] {
	const count = isWholeFromOne(sets) ? sets! : setRests.length;
	return Array.from({ length: count }, (_, index) => setRests[index] ?? setRests.at(-1) ?? '');
}

/** Changes between one rest time for all sets and one for each, carrying over what's typed. */
export function setRestsEachSet(exercise: DraftExercise, restsEachSet: boolean) {
	if (restsEachSet) {
		// The list is kept if the single time is still the one it gave.
		if (exercise.rest !== (exercise.setRests[0] ?? '')) exercise.setRests = [exercise.rest];
	} else {
		exercise.rest = exercise.setRests[0] ?? '';
	}
	exercise.restsEachSet = restsEachSet;
}

export function changeSetRest(exercise: DraftExercise, setIndex: number, typed: string) {
	const setRests = readSetRests(exercise);
	setRests[setIndex] = typed;
	exercise.setRests = setRests;
}

const isBlank = (typed: string) => typed.trim() === '';

/** Whether it's blank or a number of seconds that the format allows. */
const isRestTime = (typed: string) =>
	isBlank(typed) || (/^\d+$/.test(typed.trim()) && Number.isSafeInteger(Number(typed)));

/** The typed rest times as the setup has them. They must have no problems. */
function readRestSeconds(exercise: DraftExercise): ExerciseInDay['restSeconds'] {
	if (!exercise.restsEachSet) return isBlank(exercise.rest) ? undefined : Number(exercise.rest);
	const setRests = readSetRests(exercise);
	return setRests.every(isBlank) ? undefined : setRests.map(Number);
}

function findRestProblem(exercise: DraftExercise): string | null {
	const typed = exercise.restsEachSet ? readSetRests(exercise) : [exercise.rest];
	if (!typed.every(isRestTime)) return 'rest times must be whole numbers of seconds, 0 or more.';
	if (typed.some(isBlank) && !typed.every(isBlank)) {
		return 'give a rest time for every set, or leave them all empty.';
	}
	return null;
}

/** What has to be fixed before the draft can be saved, as whole sentences. */
export function findDraftProblems(
	{ name, exercises }: Draft,
	nameOfExercise: (exerciseId: string) => string
): string[] {
	const problems: string[] = [];
	if (name.trim() === '') problems.push('Give the workout a name.');
	if (exercises.length === 0) problems.push('Add at least one exercise.');
	for (const drafted of exercises) {
		const { exerciseId, sets, minReps, maxReps } = drafted;
		const exercise = nameOfExercise(exerciseId);
		if (!isWholeFromOne(sets)) {
			problems.push(`${exercise}: sets must be a whole number of 1 or more.`);
		}
		if (!isWholeFromOne(minReps) || !isWholeFromOne(maxReps)) {
			problems.push(`${exercise}: reps must be whole numbers of 1 or more.`);
		} else if (minReps! > maxReps!) {
			problems.push(`${exercise}: the fewest reps can't be more than the most reps.`);
		}
		const restProblem = findRestProblem(drafted);
		if (restProblem) problems.push(`${exercise}: ${restProblem}`);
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
		// Compared with what was opened, so that a note an app wrote is left alone unless it's edited.
		if (exercise.note !== (current.note ?? '')) changes.note = exercise.note.trim() || undefined;
		const restSeconds = readRestSeconds(exercise);
		if (JSON.stringify(restSeconds) !== JSON.stringify(current.restSeconds)) {
			changes.restSeconds = restSeconds;
		}
		if (Object.keys(changes).length > 0) setup = changeExercise(setup, key, index, changes);
	});

	const labels = exercises.map(({ superset }) => superset);
	const isRegrouped = setup.programme.days[key].exercises.some(
		({ superset }, index) => superset !== labels[index]
	);
	return isRegrouped ? setSupersets(setup, key, labels) : setup;
}
