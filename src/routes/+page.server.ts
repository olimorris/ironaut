import { redirect } from '@sveltejs/kit';
import { endSession } from '#lib/server/auth/sessions.ts';
import { getDb } from '#lib/server/db/index.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	signOut({ cookies }) {
		endSession(getDb(), cookies);
		redirect(303, '/sign-in');
	}
};
