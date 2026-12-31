import { z } from 'zod';
import type { InputProblem } from '../../equipment/index.ts';
import { readWorkoutSet, type WorkoutSet } from '../../history/index.ts';

/** A correction, a removal or a putting back of a set, as the API receives it. */
export interface SetEdit {
	/** A UUID made on the device for this edit, so that sending it again changes nothing. */
	id: string;
	/** When the person made it, by the device's clock, in the form that `Date.toISOString()` gives. */
	editedAt: string;
	/** True to remove the set. False to keep it, or to put it back if it was removed. */
	isRemoved: boolean;
	/** The whole set as it should be, not only what changed. */
	set: WorkoutSet;
}

const setEdit = z.strictObject({
	// The same forms as a set's own ID and times, so each has only one way to be written.
	id: z
		.string()
		.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, {
			error: 'Use a UUID in lowercase.'
		}),
	editedAt: z.iso.datetime({
		precision: 3,
		error: 'Use a UTC time with milliseconds, such as 2026-12-31T18:30:00.000Z.'
	}),
	isRemoved: z.boolean({ error: 'Use true or false.' }),
	set: z.record(z.string(), z.unknown(), { error: 'Send a JSON object.' })
});

/** Checks an edit. A problem inside the set has a field such as `set.fullReps`. */
export function readSetEdit(input: unknown): { value: SetEdit } | { problem: InputProblem } {
	const edit = setEdit.safeParse(input);
	if (!edit.success) return { problem: describeProblem(edit.error.issues[0], input) };

	const set = readWorkoutSet(edit.data.set);
	if ('problem' in set) {
		const { field, message } = set.problem;
		return { problem: { field: `set.${field}`, message } };
	}
	// The edit log keeps the first send under the set's ID.
	if (edit.data.id === set.value.id) {
		return { problem: { field: 'id', message: "id: Use a new UUID, not the set's own." } };
	}
	return { value: { ...edit.data, set: set.value } };
}

function describeProblem(issue: z.core.$ZodIssue, input: unknown): InputProblem {
	if (issue.code === 'unrecognized_keys') {
		const [field] = issue.keys;
		return { field, message: `There's no field called ${field}.` };
	}
	if (issue.path.length === 0) return { field: 'body', message: 'Send a JSON object.' };

	const field = String(issue.path[0]);
	const isMissing = (input as Record<string, unknown>)[field] === undefined;
	return { field, message: isMissing ? `${field} is missing.` : `${field}: ${issue.message}` };
}
