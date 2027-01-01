import { z } from 'zod';
import type { InputProblem } from '../../equipment/index.ts';
import type { WorkoutSet } from '../../history/index.ts';
import { describeProblem, readWorkoutSet, time, uuid } from '../../history/input.ts';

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
	id: uuid,
	editedAt: time,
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
