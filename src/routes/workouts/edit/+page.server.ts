import { redirect } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { listUserExercises } from '#lib/server/exercises/index.ts';
import { readSetupToEdit } from '#lib/server/setups/index.ts';
import type { PageServerLoad } from './$types';

// `locals.user` is set on every page that isn't public. See `src/hooks.server.ts`.

export const load: PageServerLoad = ({ locals, url }) => {
	// Reading this loads the data again whenever an editor opens, so that it opens the latest setup.
	void url.search;
	const db = getDb();
	const userId = locals.user!.id;
	const editing = readSetupToEdit(db, userId);
	// The Workouts page says why the setup can't be edited.
	if ('errors' in editing) redirect(303, '/workouts');
	return { accountId: userId, editing, exercises: listUserExercises(db, userId) };
};
