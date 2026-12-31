import { randomUUID } from 'node:crypto';
import { error, fail } from '@sveltejs/kit';
import { MAX_WEIGHT_KG } from '#lib/equipment/input.ts';
import { readWorkoutSet, type WorkoutSet } from '#lib/history/index.ts';
import { getDb } from '#lib/server/db/index.ts';
import {
	editSet,
	readHistory,
	readSetVersions,
	type StoredSet
} from '#lib/server/history/index.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import { parseNumber } from '#lib/ui/number.ts';
import { fieldNumber, formatKg, toKg, WEIGHT_UNITS, type WeightUnit } from '#lib/weight.ts';
import { dayNameReader, exerciseNameReader } from '../names.server.ts';
import type { Actions, PageServerLoad } from './$types';

// `locals.user` is set on every page that isn't public. See `src/hooks.server.ts`.

interface ListedExercise {
	/** Its place and its ID, which only together are unique in a workout. */
	key: string;
	position: number;
	name: string;
	sets: WorkoutSet[];
}

export const load: PageServerLoad = ({ locals, params }) => {
	const db = getDb();
	const userId = locals.user!.id;
	const workout = readHistory(db, userId, { from: '0000-01-01', to: '9999-12-31' }).find(
		({ id }) => id === params.session
	);
	if (!workout) error(404, 'No such workout');

	const exerciseName = exerciseNameReader(db, userId);
	// An exercise done twice in one workout has two places in it, and is listed twice. Two exercises
	// can also share a place, such as when one was swapped for the other.
	const exercises = new Map<string, ListedExercise>();
	for (const set of workout.sets) {
		const { position, exercise } = set;
		const key = `${position} ${exercise}`;
		const listed = exercises.get(key) ?? {
			key,
			position,
			name: exerciseName(exercise),
			sets: []
		};
		listed.sets.push(set);
		exercises.set(key, listed);
	}

	return {
		weightUnit: weightUnit(db, userId),
		date: workout.date,
		dayName: dayNameReader(db, userId)(workout),
		exercises: [...exercises.values()].sort((a, b) => a.position - b.position)
	};
};

/** The set as it's stored now, if it's one of this person's sets in this workout. */
function storedSet(userId: number, sessionId: string, setId: string): StoredSet {
	const current = readSetVersions(getDb(), userId, setId)?.[0];
	if (current?.set.sessionId !== sessionId) error(404, 'No such set');
	return { set: current.set, isRemoved: current.isRemoved };
}

/**
 * Logs the change as an edit made now. If the version in use is from this same millisecond, the edit
 * is dated just after it, because a tie would go to the higher random ID (docs/adr/0017).
 */
function saveEdit(userId: number, { set, isRemoved }: StoredSet) {
	const db = getDb();
	const now = Date.now();
	const lastEditedAt = readSetVersions(db, userId, set.id)?.[0].editedAt;
	const isSameMillisecond = lastEditedAt != null && Date.parse(lastEditedAt) === now;
	const editedAt = new Date(isSameMillisecond ? now + 1 : now).toISOString();
	editSet(db, userId, { id: randomUUID(), editedAt, isRemoved, set });
}

/** What was typed in the set's fields, as the set to store. */
function readTypedSet(
	form: FormData,
	stored: WorkoutSet,
	unit: WeightUnit
): { value: WorkoutSet } | { problems: Record<string, string> } {
	const number = (name: string) => parseNumber(String(form.get(name) ?? ''));
	const typedWeight = number('weight');
	// The field shows a rounded number, so an untouched one must not replace the exact weight.
	const isWeightUnchanged = typedWeight === fieldNumber(stored.weightKg, unit);
	let weightKg = stored.weightKg;
	if (!isWeightUnchanged) {
		weightKg = typedWeight === null ? NaN : toKg(typedWeight, unit);
	}

	const checked = readWorkoutSet({
		...stored,
		weightKg,
		fullReps: number('fullReps'),
		partialReps: number('partialReps') ?? 0,
		restPauseReps: number('restPauseReps') ?? 0,
		isWarmup: form.has('isWarmup'),
		reachedFailure: form.has('reachedFailure')
	});
	if ('value' in checked) return checked;

	const { field } = checked.problem;
	const message =
		field === 'weightKg'
			? `Type a weight from 0 to ${formatKg(MAX_WEIGHT_KG, unit)}.`
			: 'Type a whole number, 0 or more.';
	return { problems: { [field]: message } };
}

export const actions: Actions = {
	async correct({ request, locals, params }) {
		const userId = locals.user!.id;
		const form = await request.formData();
		const previous = storedSet(userId, params.session, String(form.get('setId')));
		if (previous.isRemoved) {
			return fail(409, { problems: { set: 'This set has since been removed.' } });
		}
		// The unit the field was shown in. The person's unit may have changed on another device since.
		const unit =
			WEIGHT_UNITS.find((unit) => unit === form.get('unit')) ?? weightUnit(getDb(), userId);

		const typed = readTypedSet(form, previous.set, unit);
		if ('problems' in typed) return fail(400, { problems: typed.problems });

		saveEdit(userId, { set: typed.value, isRemoved: false });
		return { previous };
	},

	async remove({ request, locals, params }) {
		const userId = locals.user!.id;
		const form = await request.formData();
		const previous = storedSet(userId, params.session, String(form.get('setId')));

		saveEdit(userId, { set: previous.set, isRemoved: true });
		return { previous };
	},

	/** Puts a set back as `correct` or `remove` found it. */
	async undo({ request, locals, params }) {
		const userId = locals.user!.id;
		const form = await request.formData();
		const { set, isRemoved } = JSON.parse(String(form.get('previous')));
		const checked = readWorkoutSet(set);
		if ('problem' in checked || typeof isRemoved !== 'boolean') error(400, "Can't undo that");
		storedSet(userId, params.session, checked.value.id);

		saveEdit(userId, { set: { ...checked.value, sessionId: params.session }, isRemoved });
	}
};
