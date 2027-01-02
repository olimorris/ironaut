import { randomUUID } from 'node:crypto';
import { error, fail } from '@sveltejs/kit';
import { readWorkoutSet } from '#lib/history/index.ts';
import { getDb } from '#lib/server/db/index.ts';
import { editSet, readSetVersions, type StoredSet } from '#lib/server/history/index.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import { WEIGHT_UNITS } from '#lib/weight.ts';
import { groupByExercise } from '../history-view.ts';
import { listData, readAllHistory } from '../list.server.ts';
import { dayNameReader, exerciseNameReader } from '../names.server.ts';
import { readTypedSet } from '../typed-set.ts';
import type { Actions, PageServerLoad } from './$types';

// `locals.user` is set on every page that isn't public. See `src/hooks.server.ts`.

export const load: PageServerLoad = ({ locals, params, url }) => {
	const db = getDb();
	const userId = locals.user!.id;
	const readAt = new Date().toISOString();
	const history = readAllHistory(db, userId);
	const workout = history.find(({ id }) => id === params.session);
	if (!workout) error(404, 'No such workout');

	const { sets, ...session } = workout;
	return {
		accountId: userId,
		readAt,
		weightUnit: weightUnit(db, userId),
		session,
		dayName: dayNameReader(db, userId)(workout),
		exercises: groupByExercise(sets, exerciseNameReader(db, userId)),
		list: listData(db, userId, history, readAt, url.searchParams.get('exercise'))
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

/** The page's script changes sets on the device instead. These work before it has loaded. */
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
