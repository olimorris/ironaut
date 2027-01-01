// Adds the workouts read from a Strong export to a person's history. `previewStrongImport` says what
// that would do, and `saveStrongImport` does it.

import { randomUUID } from 'node:crypto';
import { MAX_WEIGHT_KG } from '../../equipment/index.ts';
import type { EquipmentType, Muscle } from '../../exercises/index.ts';
import type { WorkoutSet } from '../../history/index.ts';
import type { Setup } from '../../setup/index.ts';
import type { StrongSet, StrongWorkout } from '../../strong/index.ts';
import type { Db } from '../db/index.ts';
import { listEquipment } from '../equipment/index.ts';
import { usualEquipment } from '../equipment/usual.ts';
import {
	createCustomExercise,
	listUserExercises,
	type FieldError,
	type UsableExercise
} from '../exercises/index.ts';
import { newExerciseSchema, parseInput } from '../exercises/input.ts';
import { addWorkout, findSession } from '../history/index.ts';
import { toCurrentFormat } from '../setups/current-format.ts';
import { currentRevision } from '../setups/index.ts';
import { sessionIdFor, setIdFor } from './ids.ts';
import { isTimeZone, utcReader } from './local-time.ts';

export interface NewStrongExercise {
	name: string;
	equipment: EquipmentType;
	mainMuscles: Muscle[];
	secondaryMuscles?: Muscle[];
}

/** What to do with the sets of one Strong exercise name. */
export type ExerciseChoice =
	| { kind: 'existing'; exerciseId: string }
	| { kind: 'new'; exercise: NewStrongExercise }
	| { kind: 'leaveOut' };

export interface StrongImportInput {
	workouts: readonly StrongWorkout[];
	/** One for each exercise name in the workouts, by that name. */
	choices: ReadonlyMap<string, ExerciseChoice>;
	/** An IANA name such as "Europe/Oslo", for the file's local times. */
	timeZone: string;
}

export interface ImportCounts {
	newWorkouts: number;
	newSets: number;
	/** Workouts already in their history, which are left as they are. */
	existingWorkouts: number;
	/** In the order the file has them. Counts only workouts that aren't in their history. */
	leftOutExercises: { name: string; sets: number }[];
}

/** The counts for what was done, or would be. Errors mean that nothing can be imported. */
export type ImportResult = { counts: ImportCounts } | { errors: FieldError[] };

type CheckedChoice =
	| { kind: 'existing'; exercise: UsableExercise }
	/** `input` is what `createCustomExercise` takes. */
	| { kind: 'new'; input: NewStrongExercise & { requestId: string } }
	| { kind: 'leaveOut' };

/** A set to add, with what's needed to make it into a row of history. */
interface PlannedSet {
	exerciseName: string;
	/** Where it is among all the workout's sets, including those left out. */
	index: number;
	position: number;
	set: StrongSet;
}

interface PlannedWorkout {
	workout: StrongWorkout;
	sets: PlannedSet[];
}

interface Plan {
	/** Those to add. */
	workouts: PlannedWorkout[];
	choices: ReadonlyMap<string, CheckedChoice>;
	counts: ImportCounts;
}

/**
 * What saving would do. Adds no workouts, sets or exercises. It gives the same counts as saving the
 * same input, as long as their history doesn't change in between.
 */
export function previewStrongImport(
	db: Db,
	userId: number,
	input: StrongImportInput
): ImportResult {
	const planned = planImport(db, userId, input);
	return 'errors' in planned ? planned : { counts: planned.plan.counts };
}

/**
 * Adds every workout that isn't in their history yet, all of them or, if anything fails, none.
 * Workouts already there are left as they are, including sets they've corrected or removed since.
 */
export function saveStrongImport(db: Db, userId: number, input: StrongImportInput): ImportResult {
	return db.transaction(
		() => {
			const planned = planImport(db, userId, input);
			if ('errors' in planned) return planned;
			addPlanned(db, userId, planned.plan, input.timeZone);
			return { counts: planned.plan.counts };
		},
		{ behavior: 'immediate' }
	);
}

/** Checks the input and works out what to add, without writing any of it. */
function planImport(
	db: Db,
	userId: number,
	{ workouts, choices, timeZone }: StrongImportInput
): { plan: Plan } | { errors: FieldError[] } {
	const checked = checkChoices(db, userId, workouts, choices);
	const errors = [...checked.errors];
	if (!isTimeZone(timeZone)) {
		const message = `${JSON.stringify(timeZone)} isn't a time zone, such as "Europe/Oslo"`;
		errors.push({ path: 'timeZone', message });
	}
	if (errors.length > 0) return { errors };

	const toAdd: PlannedWorkout[] = [];
	const leftOut = new Map<string, number>();
	let existingWorkouts = 0;
	for (const workout of workouts) {
		if (findSession(db, userId, sessionIdFor(workout))) {
			existingWorkouts++;
			continue;
		}
		const sets: PlannedSet[] = [];
		let index = 0;
		for (const [place, exercise] of workout.exercises.entries()) {
			const isLeftOut = checked.choices.get(exercise.name)!.kind === 'leaveOut';
			for (const set of exercise.sets) {
				if (isLeftOut) {
					leftOut.set(exercise.name, (leftOut.get(exercise.name) ?? 0) + 1);
				} else {
					sets.push({ exerciseName: exercise.name, index, position: place + 1, set });
				}
				index++;
			}
		}
		// An empty session would stop a later import from adding the workout.
		if (sets.length > 0) toAdd.push({ workout, sets });
	}

	const weightErrors = findWeightErrors(toAdd);
	if (weightErrors.length > 0) return { errors: weightErrors };

	const counts: ImportCounts = {
		newWorkouts: toAdd.length,
		newSets: toAdd.reduce((total, { sets }) => total + sets.length, 0),
		existingWorkouts,
		leftOutExercises: [...leftOut].map(([name, sets]) => ({ name, sets }))
	};
	return { plan: { workouts: toAdd, choices: checked.choices, counts } };
}

/** The choice for each exercise name in the workouts. It's only complete if there are no errors. */
function checkChoices(
	db: Db,
	userId: number,
	workouts: readonly StrongWorkout[],
	choices: ReadonlyMap<string, ExerciseChoice>
): { choices: Map<string, CheckedChoice>; errors: FieldError[] } {
	const exercisesById = new Map(
		listUserExercises(db, userId).map((exercise) => [exercise.id, exercise])
	);
	const names = new Set(workouts.flatMap(({ exercises }) => exercises.map(({ name }) => name)));
	const checked = new Map<string, CheckedChoice>();
	const errors: FieldError[] = [];

	for (const name of names) {
		const choice = choices.get(name);
		const path = `choices[${JSON.stringify(name)}]`;
		if (!choice) {
			errors.push({ path, message: `Choose what to do with ${JSON.stringify(name)}` });
		} else if (choice.kind === 'existing') {
			const exercise = exercisesById.get(choice.exerciseId);
			if (exercise) {
				checked.set(name, { kind: 'existing', exercise });
			} else {
				const message = `There is no exercise with the ID ${JSON.stringify(choice.exerciseId)}`;
				errors.push({ path: `${path}.exerciseId`, message });
			}
		} else if (choice.kind === 'new') {
			const input = { ...choice.exercise, requestId: randomUUID() };
			const parsed = parseInput(newExerciseSchema, input);
			if ('errors' in parsed) {
				errors.push(
					...parsed.errors.map((error) => ({ ...error, path: `${path}.exercise.${error.path}` }))
				);
			} else {
				checked.set(name, { kind: 'new', input });
			}
		} else {
			checked.set(name, { kind: 'leaveOut' });
		}
	}
	return { choices: checked, errors };
}

/** History holds no weight over the limit, and the app couldn't save a correction to one. */
function findWeightErrors(workouts: readonly PlannedWorkout[]): FieldError[] {
	return workouts.flatMap(({ workout, sets }) =>
		sets
			.filter(({ set }) => set.weightKg > MAX_WEIGHT_KG)
			.map(({ exerciseName }) => ({
				path: `choices[${JSON.stringify(exerciseName)}]`,
				message:
					`A set of ${JSON.stringify(exerciseName)} on ${workout.startedAt.slice(0, 10)} is ` +
					`over ${MAX_WEIGHT_KG} kg. Leave the exercise out, or correct the file`
			}))
	);
}

/** Has to run in a transaction with the planning, so that nothing is half added. */
function addPlanned(db: Db, userId: number, { workouts, choices }: Plan, timeZone: string) {
	if (workouts.length === 0) return;

	const exercises = exercisesFor(db, userId, workouts, choices);
	// All picked before anything is added, so that they come from the history before this import.
	const pieces = listEquipment(db, userId);
	const equipmentIds = new Map<string, string>();
	for (const exercise of exercises.values()) {
		if (equipmentIds.has(exercise.id)) continue;
		equipmentIds.set(exercise.id, usualEquipment(db, userId, exercise, pieces));
	}

	const { revision, setup } = currentRevision(db, userId);
	const dayFor = dayReader(db, userId, setup);
	const toUtc = utcReader(timeZone);
	for (const { workout, sets } of workouts) {
		const startedAt = toUtc(workout.startedAt);
		const session = {
			id: sessionIdFor(workout),
			date: workout.startedAt.slice(0, 10),
			startedAt,
			setupDay: dayFor(workout.name)
		};
		const rows = sets.map(({ exerciseName, index, position, set }): WorkoutSet => {
			const exercise = exercises.get(exerciseName)!;
			return {
				id: setIdFor(workout, index),
				sessionId: session.id,
				exercise: exercise.id,
				equipment: equipmentIds.get(exercise.id)!,
				position,
				weightKg: set.weightKg,
				fullReps: set.reps,
				partialReps: 0,
				restPauseReps: 0,
				isWarmup: set.isWarmUp,
				reachedFailure: set.reachedFailure,
				setupRevision: revision,
				// The file has no time for each set. History keeps these in the order they're added.
				completedAt: startedAt
			};
		});
		addWorkout(db, userId, session, rows);
	}
}

/** The exercise for each name that the workouts use, adding the new ones among them. */
function exercisesFor(
	db: Db,
	userId: number,
	workouts: readonly PlannedWorkout[],
	choices: ReadonlyMap<string, CheckedChoice>
): Map<string, UsableExercise> {
	const names = new Set(workouts.flatMap(({ sets }) => sets.map((set) => set.exerciseName)));
	const exercises = new Map<string, UsableExercise>();
	for (const name of names) {
		const choice = choices.get(name)!;
		if (choice.kind === 'existing') {
			exercises.set(name, choice.exercise);
		} else if (choice.kind === 'new') {
			const added = createCustomExercise(db, userId, choice.input);
			// It was checked while planning. Throwing undoes the whole import.
			if ('errors' in added) throw new Error(`Couldn't add ${JSON.stringify(name)}`);
			exercises.set(name, added.exercise);
		}
	}
	return exercises;
}

/**
 * Gives a workout the key of the day in the setup that has its name, ignoring case. Without one, or
 * if the setup can't be read, the name is kept.
 */
function dayReader(db: Db, userId: number, setup: Setup): (workoutName: string) => string {
	const current = toCurrentFormat(db, userId, setup);
	const days = current.ok ? Object.entries(current.setup.programme.days) : [];
	return (workoutName) => {
		const name = workoutName.toLowerCase();
		return days.find(([, day]) => day.name.toLowerCase() === name)?.[0] ?? workoutName;
	};
}
