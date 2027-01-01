import { redirect } from '@sveltejs/kit';
import { endSession } from '#lib/server/auth/sessions.ts';
import { getDb } from '#lib/server/db/index.ts';
import { listUserExercises } from '#lib/server/exercises/index.ts';
import { readHistory } from '#lib/server/history/index.ts';
import { currentRevision } from '#lib/server/setups/index.ts';
import type { Actions, PageServerLoad } from './$types';

// `locals.user` is set on every page that isn't public. See `src/hooks.server.ts`.

export const load: PageServerLoad = ({ locals }) => {
	const db = getDb();
	const userId = locals.user!.id;
	const readAt = new Date().toISOString();
	const { revision, setup } = currentRevision(db, userId);
	return {
		accountId: userId,
		readAt,
		received: { revision, setup },
		exercises: listUserExercises(db, userId).map(({ id, name }) => ({ id, name })),
		sessions: readHistory(db, userId, { from: '0000-01-01', to: '9999-12-31' }).map(
			({ sets, ...session }) => ({ ...session, hasSets: sets.length > 0 })
		)
	};
};

export const actions: Actions = {
	signOut({ cookies }) {
		endSession(getDb(), cookies);
		redirect(303, '/sign-in');
	}
};
