import { error, fail } from '@sveltejs/kit';
import { withOwnProof } from '#lib/server/auth/own-proof.ts';
import { getDb } from '#lib/server/db/index.ts';
import { createKey, keyNameProblem, MAX_KEY_NAME_LENGTH } from '#lib/server/keys/keys.ts';
import { appAddresses } from '#lib/server/oauth/address.ts';
import { ACCESS_LEVELS, PROPOSE } from '#lib/server/oauth/scopes.ts';
import { hasTwoFactor } from '#lib/server/two-factor/store.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => ({
	accessLevels: ACCESS_LEVELS,
	maxNameLength: MAX_KEY_NAME_LENGTH,
	twoFactor: hasTwoFactor(getDb(), locals.user!.id),
	/** Undefined without `ORIGIN`. The page then uses the address it's open at. */
	mcpAddress: appAddresses()?.mcp,
	/** Only for showing the setup before the page's script has run. */
	requestOrigin: url.origin
});

export const actions: Actions = {
	async default(event) {
		const form = await event.request.formData();
		const read = (field: string) => String(form.get(field) ?? '');
		const name = read('name').trim();
		const scope = read('scope');
		const proof = { password: read('password'), code: read('code') };

		// The page always sends one of these, so there's no field to show this by.
		if (!ACCESS_LEVELS.some((level) => level.scope === scope)) {
			error(400, 'Pick what the key can do.');
		}
		// The name goes before the proof, so a slip in it doesn't use up a code.
		const nameProblem = keyNameProblem(name);
		if (nameProblem) return fail(400, { name, scope, problems: { name: nameProblem } });

		const db = getDb();
		const user = event.locals.user!;
		const result = await withOwnProof(db, event, user, proof, () =>
			createKey(db, { userId: user.id, name, scope })
		);
		if ('problems' in result) return fail(400, { name, scope, problems: result.problems });

		// Set here, not in `load`, which doesn't run when the page's script sends the form.
		event.setHeaders({ 'cache-control': 'no-store' });
		const canPropose = scope.split(' ').includes(PROPOSE);
		return { made: { ...result.done, name, canPropose } };
	}
};
