import { fail, redirect } from '@sveltejs/kit';
import { endAllSessions } from '#lib/server/auth/sessions.ts';
import { getDb } from '#lib/server/db/index.ts';
import { listKeys } from '#lib/server/keys/keys.ts';
import { listConnections } from '#lib/server/oauth/connections.ts';
import { hasTwoFactor } from '#lib/server/two-factor/store.ts';
import { setWeightUnit, weightUnit } from '#lib/server/weight/unit.ts';
import { WEIGHT_UNITS } from '#lib/weight.ts';
import type { Actions, PageServerLoad } from './$types';

// `locals.user` is set on every page that isn't public. See `src/hooks.server.ts`.

export const load: PageServerLoad = ({ locals }) => ({
	weightUnit: weightUnit(getDb(), locals.user!.id),
	twoFactorOn: hasTwoFactor(getDb(), locals.user!.id),
	isAdmin: locals.user!.role === 'admin',
	/** Each app's name once, however many times it's connected. */
	connectedApps: [
		...new Set(listConnections(getDb(), locals.user!.id).map(({ appName }) => appName))
	],
	keyCount: listKeys(getDb(), locals.user!.id).length
});

export const actions: Actions = {
	async weightUnit({ request, locals }) {
		const value = (await request.formData()).get('weightUnit');
		const unit = WEIGHT_UNITS.find((unit) => unit === value);
		if (!unit) return fail(400);
		setWeightUnit(getDb(), locals.user!.id, unit);
	},

	signOutEverywhere({ cookies, locals }) {
		endAllSessions(getDb(), cookies, locals.user!.id);
		redirect(303, '/sign-in');
	}
};
