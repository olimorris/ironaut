import { createHash } from 'node:crypto';
import { z } from 'zod';
import { MAX_WEIGHT_KG, type Equipment } from '../../equipment/index.ts';
import type { WorkoutSession, WorkoutSet } from '../../history/index.ts';
import type { Db } from '../db/index.ts';
import { equipmentNames, listEquipment } from '../equipment/index.ts';
import { listUserExercises, type FieldError, type UsableExercise } from '../exercises/index.ts';
import { addWorkout, findSession, readHistory, readSetVersions } from '../history/index.ts';
import { PROPOSE, READ } from '../oauth/scopes.ts';
import { currentRevision, readRevision, userExerciseNames } from '../setups/index.ts';
import { ADDS_ONLY, defineTool, refusedFields } from './define-tool.ts';
import { isRepeat, requestId } from './repeats.ts';

const HOUR_MS = 60 * 60 * 1000;
/** What the app stores as a set's equipment when the person has none of the right type. */
const NO_EQUIPMENT = 'none';

const wholeNumberFrom = (lowest: number) => {
	const error = `Use a whole number, ${lowest} or more`;
	return z.int({ error }).min(lowest, { error });
};
const time = z.iso.datetime({
	offset: true,
	error: 'Use a time with its offset from UTC, such as 2026-12-31T18:30:00+01:00'
});
const weightError = `Use a weight in kg, from 0 to ${MAX_WEIGHT_KG}`;

const setInput = z.strictObject({
	weightKg: z
		.number({ error: weightError })
		.min(0, { error: weightError })
		.max(MAX_WEIGHT_KG, { error: weightError })
		.describe(
			'The weight in kg. Multiply lb by 0.45359237 and do not round. For a barbell include the bar, for dumbbells give one dumbbell, and for bodyweight give only the weight added, so 0 means none.'
		),
	fullReps: wholeNumberFrom(0).describe('Full reps. Leave partial and rest-pause reps out of it.'),
	partialReps: wholeNumberFrom(0).default(0).describe('Partial reps. 0 if left out.'),
	restPauseReps: wholeNumberFrom(0)
		.default(0)
		.describe('Reps done after a short pause within the set. 0 if left out.'),
	isWarmup: z.boolean().default(false).describe('True for a warm-up set. False if left out.'),
	reachedFailure: z
		.boolean()
		.default(false)
		.describe('True if the person said that they took the set to failure. False if left out.'),
	completedAt: time
		.optional()
		.describe(
			'When the set was done, with the offset from UTC. Leave it out unless the person said, and it gets the time of the set before it, or the start of the workout. It cannot be earlier than a time given for a set before it, including in an earlier exercise.'
		)
});

const input = z.strictObject({
	requestId,
	date: z.iso
		.date({ error: 'Use a real date written as YYYY-MM-DD' })
		.describe('The day of the workout where the person was, as YYYY-MM-DD'),
	startedAt: time
		.optional()
		.describe(
			'When it started, with the offset from UTC, such as 2026-12-31T18:30:00+01:00. Leave it out unless the person said, and Ironaut picks a time on that day.'
		),
	setupDay: z
		.string()
		.describe(
			'The key of the training day they did, from `programme.days` in get_setup, such as "push". If they did something else, give the day that is closest to it.'
		),
	setupRevision: wholeNumberFrom(1)
		.optional()
		.describe(
			'The revision of the setup they were following. Leave it out for the one get_setup returns.'
		),
	exercises: z
		.array(
			z.strictObject({
				exercise: z.string().describe('An exercise ID from search_exercises or create_exercise'),
				equipment: z
					.string()
					.optional()
					.describe(
						"The ID of a piece of this person's equipment, from read_history. If left out, it is what they last used for this exercise, or else their first piece of the right type. The reply says which."
					),
				sets: z
					.array(setInput)
					.min(1, 'Give at least one set')
					.max(50, 'Give at most 50 sets')
					.describe('One item for each set, in the order they were done. Repeat identical sets.')
			})
		)
		.min(1, 'Give at least one exercise')
		.max(50, 'Give at most 50 exercises')
		.describe(
			'In the order they were done. The order matters, because progress is compared with workouts that had the exercise in the same place.'
		)
});

const output = z.object({
	isRepeat,
	sessionId: z.string().describe('The ID of the workout, which read_history gives as `id`'),
	date: z.string(),
	startedAt: z.string().describe('In UTC. Picked by Ironaut if you left it out.'),
	setupDay: z.string(),
	setupRevision: z.number(),
	exercises: z
		.array(
			z.object({
				position: z.number().describe("The exercise's place in the workout, from 1"),
				exercise: z.string().describe('The exercise ID'),
				exerciseName: z.string(),
				equipment: z
					.string()
					.describe(`The equipment ID, or "${NO_EQUIPMENT}" if they have none of the right type`),
				equipmentName: z
					.string()
					.describe('Tell the person which it was if you left the equipment out'),
				sets: z.array(
					z.object({
						weightKg: z.number(),
						fullReps: z.number(),
						partialReps: z.number(),
						restPauseReps: z.number(),
						isWarmup: z.boolean(),
						reachedFailure: z.boolean(),
						completedAt: z.string().describe('In UTC')
					})
				)
			})
		)
		.describe('What was saved, before any changes the person has made since')
});

type Input = z.infer<typeof input>;
type SavedExercise = z.infer<typeof output>['exercises'][number];

export const logWorkout = defineTool({
	name: 'log_workout',
	title: 'Log a workout',
	description:
		"Adds a workout that this person has done to their history, with every set. It's all saved, or " +
		'none of it is, and an error names each field to fix. All weights are in kg. Ask the person for ' +
		'any weight or reps they left out, and never guess. Call get_setup first for the training day, ' +
		"and search_exercises for the exercise IDs. If Ironaut doesn't have an exercise, add it with " +
		'create_exercise. To avoid logging a workout twice, check read_history for that day. You cannot ' +
		'change or remove a workout afterwards.',
	requiredScopes: [READ, PROPOSE],
	annotations: ADDS_ONLY,
	input,
	output,
	run(db, userId, workout) {
		// First, because equipment that was removed since would otherwise turn a repeat into an error.
		if (findSession(db, userId, sessionIdFor(workout.requestId))) {
			return { isRepeat: true, ...savedWorkout(db, userId, workout.requestId) };
		}
		const { session, sets } = checkWorkout(db, userId, workout);
		const { isNew } = addWorkout(db, userId, session, sets);
		return { isRepeat: !isNew, ...savedWorkout(db, userId, workout.requestId) };
	}
});

/** The session and sets to store. Throws a refusal that names every field to fix. */
function checkWorkout(
	db: Db,
	userId: number,
	workout: Input
): { session: WorkoutSession; sets: WorkoutSet[] } {
	const now = Date.now();
	const setupRevision = workout.setupRevision ?? currentRevision(db, userId).revision;
	const { equipmentIds, errors: equipmentErrors } = chooseEquipment(db, userId, workout);
	const errors = [
		...findTimeErrors(workout, now),
		...findSetupErrors(db, userId, setupRevision, workout.setupDay),
		...equipmentErrors
	];
	if (errors.length > 0) throw refusedFields(errors);

	const startedAt = startOf(workout, now);
	const session: WorkoutSession = {
		id: sessionIdFor(workout.requestId),
		date: workout.date,
		startedAt,
		setupDay: workout.setupDay
	};

	const sets: WorkoutSet[] = [];
	let previousTime = startedAt;
	for (const [exerciseIndex, { exercise, sets: setsGiven }] of workout.exercises.entries()) {
		for (const { completedAt: timeGiven, ...values } of setsGiven) {
			const completedAt = timeGiven ? toUtc(timeGiven) : previousTime;
			previousTime = completedAt;
			sets.push({
				...values,
				id: setIdFor(workout.requestId, sets.length),
				sessionId: session.id,
				exercise,
				equipment: equipmentIds[exerciseIndex],
				position: exerciseIndex + 1,
				setupRevision,
				completedAt
			});
		}
	}
	return { session, sets };
}

function findTimeErrors({ date, startedAt, exercises }: Input, now: number): FieldError[] {
	// Somewhere is 14 hours ahead of UTC, and somewhere else is 12 hours behind it.
	const dayStarts = Date.parse(date) - 14 * HOUR_MS;
	const dayEnds = Date.parse(date) + (24 + 12) * HOUR_MS;
	if (dayStarts > now) {
		return [{ path: 'date', message: "This day hasn't come yet. Give the day it was done" }];
	}

	const errors: FieldError[] = [];
	const checkTime = (path: string, given: string, latest: number) => {
		const time = Date.parse(given);
		if (time > now) {
			errors.push({ path, message: 'This is in the future' });
		} else if (time < dayStarts || time > latest) {
			errors.push({ path, message: `This doesn't fit a workout on ${date}` });
		}
	};
	if (startedAt) checkTime('startedAt', startedAt, dayEnds);

	// read_history puts sets in order of time, so times mustn't run backwards.
	let previousGiven: { path: string; completedAt: string } | undefined;
	for (const [exerciseIndex, { sets }] of exercises.entries()) {
		for (const [setIndex, { completedAt }] of sets.entries()) {
			if (!completedAt) continue;
			const path = `exercises[${exerciseIndex}].sets[${setIndex}].completedAt`;
			const previous = previousGiven;
			previousGiven = { path, completedAt };
			if (startedAt && Date.parse(completedAt) < Date.parse(startedAt)) {
				errors.push({ path, message: 'This is before startedAt' });
				continue;
			}
			if (previous && Date.parse(completedAt) < Date.parse(previous.completedAt)) {
				const message =
					`This is earlier than ${previous.path}. ` +
					'Give exercises and sets in the order they were done, or correct the times';
				errors.push({ path, message });
				continue;
			}
			// A workout can go on past midnight.
			checkTime(path, completedAt, dayEnds + 24 * HOUR_MS);
		}
	}
	return errors;
}

/** The start the person gave. Otherwise midday UTC, or earlier if a set or the present is. */
function startOf({ date, startedAt, exercises }: Input, now: number): string {
	if (startedAt) return toUtc(startedAt);
	const setTimes = exercises.flatMap(({ sets }) =>
		sets.flatMap(({ completedAt }) => (completedAt ? [Date.parse(completedAt)] : []))
	);
	const midday = Date.parse(date) + 12 * HOUR_MS;
	return new Date(Math.min(midday, now, ...setTimes)).toISOString();
}

function findSetupErrors(
	db: Db,
	userId: number,
	setupRevision: number,
	setupDay: string
): FieldError[] {
	const revision = readRevision(db, userId, setupRevision);
	if (!revision) {
		const message = 'There is no such revision. Leave it out, or use the one from get_setup';
		return [{ path: 'setupRevision', message }];
	}
	const { days } = revision.setup.programme;
	if (Object.hasOwn(days, setupDay)) return [];
	const keys = Object.keys(days).join(', ');
	return [{ path: 'setupDay', message: `Use a day from revision ${setupRevision}: ${keys}` }];
}

/** The equipment for each exercise, in order. It's only complete if there are no errors. */
function chooseEquipment(
	db: Db,
	userId: number,
	workout: Input
): { equipmentIds: string[]; errors: FieldError[] } {
	const exercisesById = new Map(
		listUserExercises(db, userId).map((exercise) => [exercise.id, exercise])
	);
	const pieces = listEquipment(db, userId);
	const equipmentIds: string[] = [];
	const errors: FieldError[] = [];

	for (const [index, given] of workout.exercises.entries()) {
		const exercise = exercisesById.get(given.exercise);
		if (!exercise) {
			const message =
				`There is no exercise with the ID ${JSON.stringify(given.exercise)}. ` +
				'Find its ID with search_exercises, or add it with create_exercise';
			errors.push({ path: `exercises[${index}].exercise`, message });
		}
		if (given.equipment !== undefined && !pieces.some(({ id }) => id === given.equipment)) {
			const theirs = pieces.map(({ id, name }) => `${id} (${JSON.stringify(name)})`).join(', ');
			const message = `They have no equipment with this ID. Leave it out, or use one of: ${theirs}`;
			errors.push({ path: `exercises[${index}].equipment`, message });
		}
		if (exercise) {
			equipmentIds.push(given.equipment ?? usualEquipment(db, userId, exercise, pieces));
		}
	}
	return { equipmentIds, errors };
}

/** What the app would pick, so that workouts logged either way are compared with each other. */
function usualEquipment(
	db: Db,
	userId: number,
	exercise: UsableExercise,
	pieces: readonly Equipment[]
): string {
	const lastSet = readHistory(db, userId, { exercise: exercise.id }).at(-1)?.sets.at(-1);
	const lastUsed = pieces.find(({ id }) => id === lastSet?.equipment);
	const firstOfType = pieces.find(({ type }) => type === exercise.equipment);
	return (lastUsed ?? firstOfType)?.id ?? NO_EQUIPMENT;
}

/** What the first call with this request ID saved, whatever the person has changed since. */
function savedWorkout(db: Db, userId: number, requestId: string) {
	const { id, date, startedAt, setupDay } = findSession(db, userId, sessionIdFor(requestId))!;
	const sets = firstSavedSets(db, userId, requestId);
	const exerciseNames = userExerciseNames(db, userId);
	const pieceNames = equipmentNames(db, userId);

	const exercises: SavedExercise[] = [];
	for (const set of sets) {
		if (exercises.at(-1)?.position !== set.position) {
			exercises.push({
				position: set.position,
				exercise: set.exercise,
				exerciseName: exerciseNames.get(set.exercise) ?? 'unknown',
				equipment: set.equipment,
				equipmentName: pieceNames.get(set.equipment) ?? 'unknown',
				sets: []
			});
		}
		exercises.at(-1)!.sets.push({
			weightKg: set.weightKg,
			fullReps: set.fullReps,
			partialReps: set.partialReps,
			restPauseReps: set.restPauseReps,
			isWarmup: set.isWarmup,
			reachedFailure: set.reachedFailure,
			completedAt: set.completedAt
		});
	}
	const [{ setupRevision }] = sets;
	return { sessionId: id, date, startedAt, setupDay, setupRevision, exercises };
}

function firstSavedSets(db: Db, userId: number, requestId: string): WorkoutSet[] {
	const sets: WorkoutSet[] = [];
	while (true) {
		const versions = readSetVersions(db, userId, setIdFor(requestId, sets.length));
		if (!versions) return sets;
		// The version that was first sent is always last.
		sets.push(versions.at(-1)!.set);
	}
}

const sessionIdFor = (requestId: string) => uuidFrom(`log_workout ${requestId}`);
const setIdFor = (requestId: string, index: number) =>
	uuidFrom(`log_workout ${requestId} set ${index}`);

/**
 * The same UUID for the same text, so that a repeated call finds what the first one stored. Changing
 * how it's made would let a repeat of an older call add its workout again.
 */
function uuidFrom(text: string): string {
	const hex = createHash('sha256').update(text).digest('hex');
	// Version 8 is for UUIDs made in a way of one's own. The `8` before the fourth part is the variant.
	return [
		hex.slice(0, 8),
		hex.slice(8, 12),
		`8${hex.slice(12, 15)}`,
		`8${hex.slice(15, 18)}`,
		hex.slice(18, 30)
	].join('-');
}

const toUtc = (time: string) => new Date(time).toISOString();
