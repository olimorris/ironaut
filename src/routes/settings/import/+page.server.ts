import { fail, type RequestEvent } from '@sveltejs/kit';
import { getDb, type Db } from '#lib/server/db/index.ts';
import { listUserExercises } from '#lib/server/exercises/index.ts';
import { findSession } from '#lib/server/history/index.ts';
import { sessionIdFor } from '#lib/server/strong/ids.ts';
import {
	previewStrongImport,
	saveStrongImport,
	type ImportResult,
	type StrongImportInput
} from '#lib/server/strong/index.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import type { Actions, PageServerLoad } from './$types';
import { readUpload } from './read-upload.server.ts';

// `locals.user` is set on every page that isn't public. See `src/hooks.server.ts`.

export const load: PageServerLoad = ({ locals }) => ({
	unit: weightUnit(getDb(), locals.user!.id),
	exercises: listUserExercises(getDb(), locals.user!.id).sort((a, b) =>
		a.name.localeCompare(b.name)
	)
});

/** The workouts that saving would add: new to their history, with an exercise that isn't left out. */
function workoutsToAdd(db: Db, userId: number, { workouts, choices }: StrongImportInput) {
	return workouts.filter(
		(workout) =>
			workout.exercises.some(({ name }) => choices.get(name)?.kind !== 'leaveOut') &&
			!findSession(db, userId, sessionIdFor(workout))
	);
}

/** What the preview says beyond the counts. */
function describeAdded(db: Db, userId: number, input: StrongImportInput) {
	const added = workoutsToAdd(db, userId, input);
	const dates = added.map(({ startedAt }) => startedAt.slice(0, 10)).sort();
	const names = new Set(added.flatMap(({ exercises }) => exercises.map(({ name }) => name)));
	const newExercises = [...names].flatMap((name) => {
		const choice = input.choices.get(name)!;
		return choice.kind === 'new' ? [choice.exercise.name.trim()] : [];
	});
	return { firstDate: dates.at(0), lastDate: dates.at(-1), newExercises };
}

const refuse = (result: Extract<ImportResult, { errors: unknown }>) =>
	fail(400, { problem: result.errors.map(({ message }) => message).join('. ') });

async function readRequest({ request }: RequestEvent) {
	const sent = await readUpload(request);
	return 'input' in sent ? sent : { refusal: fail(sent.status, { problem: sent.problem }) };
}

export const actions: Actions = {
	/** Says what importing would do. Stores nothing. */
	async preview(event) {
		const sent = await readRequest(event);
		if ('refusal' in sent) return sent.refusal;

		const db = getDb();
		const userId = event.locals.user!.id;
		const result = previewStrongImport(db, userId, sent.input);
		if ('errors' in result) return refuse(result);
		return { counts: result.counts, ...describeAdded(db, userId, sent.input) };
	},

	async import(event) {
		const sent = await readRequest(event);
		if ('refusal' in sent) return sent.refusal;

		const result = saveStrongImport(getDb(), event.locals.user!.id, sent.input);
		if ('errors' in result) return refuse(result);
		return { counts: result.counts };
	}
};
