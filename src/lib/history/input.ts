// Checks sessions, sets and requests for history. Whether an exercise, piece of equipment or setup
// revision exists isn't checked: it may have been deleted while the device was offline, and refusing
// the set would lose it.

import { z } from 'zod';
import { MAX_WEIGHT_KG, type InputProblem } from '../equipment';
import type { WorkoutSession, WorkoutSet } from './index';

// Values are stored and compared exactly as sent. Accepting a second way to write the same ID or
// time would let a repeat look new, or change what the device reads back.
export const uuid = z
	.string()
	.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, {
		error: 'Use a UUID in lowercase.'
	});
export const time = z.iso.datetime({
	precision: 3,
	error: 'Use a UTC time with milliseconds, such as 2026-12-31T18:30:00.000Z.'
});
const date = z.iso.date({ error: 'Use a date such as 2026-12-31.' });

const wholeNumberFrom = (lowest: number) => {
	const error = `Use a whole number, ${lowest} or more.`;
	return z.int({ error }).min(lowest, { error });
};
const text = z.string().min(1, { error: "This can't be empty." });
const trueOrFalse = z.boolean({ error: 'Use true or false.' });
const weightMessage = `Use a weight from 0 to ${MAX_WEIGHT_KG} kg.`;

const workoutSession = z.strictObject({
	id: uuid,
	date,
	startedAt: time,
	setupDay: text
});

const workoutSet = z.strictObject({
	id: uuid,
	sessionId: uuid,
	exercise: text,
	equipment: text,
	position: wholeNumberFrom(1),
	weightKg: z
		.number({ error: weightMessage })
		.min(0, { error: weightMessage })
		.max(MAX_WEIGHT_KG, { error: weightMessage }),
	fullReps: wholeNumberFrom(0),
	partialReps: wholeNumberFrom(0),
	restPauseReps: wholeNumberFrom(0),
	isWarmup: trueOrFalse,
	reachedFailure: trueOrFalse,
	setupRevision: wholeNumberFrom(1),
	completedAt: time
});

const dateRange = z
	.strictObject({ from: date, to: date })
	.refine(({ from, to }) => from <= to, { path: ['to'], error: "This can't be before from." });
const oneExercise = z.strictObject({ exercise: text });

/** Which history to read: from one date to another, both included, or every time for an exercise. */
export type HistoryFilter = z.infer<typeof dateRange> | z.infer<typeof oneExercise>;

type Checked<T> = { value: T } | { problem: InputProblem };

export const readWorkoutSession = (input: unknown): Checked<WorkoutSession> =>
	check(workoutSession, input);

export const readWorkoutSet = (input: unknown): Checked<WorkoutSet> => check(workoutSet, input);

/** Reads the filter from a URL's query. */
export function readHistoryFilter(query: Record<string, string>): Checked<HistoryFilter> {
	if (!('exercise' in query)) return check(dateRange, query);
	if ('from' in query || 'to' in query) {
		const message = 'Use either exercise, or from and to.';
		return { problem: { field: 'exercise', message } };
	}
	return check(oneExercise, query);
}

function check<T>(schema: z.ZodType<T>, input: unknown): Checked<T> {
	const result = schema.safeParse(input);
	if (result.success) return { value: result.data };
	return { problem: describeProblem(result.error.issues[0], input) };
}

export function describeProblem(issue: z.core.$ZodIssue, input: unknown): InputProblem {
	if (issue.code === 'unrecognized_keys') {
		const [field] = issue.keys;
		return { field, message: `There's no field called ${field}.` };
	}
	if (issue.path.length === 0) return { field: 'body', message: 'Send a JSON object.' };

	const field = String(issue.path[0]);
	const isMissing = (input as Record<string, unknown>)[field] === undefined;
	return { field, message: isMissing ? `${field} is missing.` : `${field}: ${issue.message}` };
}
