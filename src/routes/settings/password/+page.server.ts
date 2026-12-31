import { fail, redirect } from '@sveltejs/kit';
import { changeOwnPassword } from '#lib/server/auth/change-password.ts';
import { getDb } from '#lib/server/db/index.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	async default(event) {
		const form = await event.request.formData();
		const read = (name: string) => String(form.get(name) ?? '');

		// Only ever the account that's signed in, whatever else the form says.
		const problems = await changeOwnPassword(getDb(), event, event.locals.user!.username, {
			currentPassword: read('currentPassword'),
			newPassword: read('newPassword')
		});
		if (problems) return fail(400, { problems });
		redirect(303, '/settings');
	}
};
