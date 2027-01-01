import { fail, redirect } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { clearTrainingData } from '#lib/server/training-data/clear.ts';
import { countTrainingData } from '#lib/server/training-data/count.ts';
import { CHOICES, CONFIRMATION_WORD, isConfirmationWord } from './confirmation.ts';
import type { Actions, PageServerLoad } from './$types';

// `locals.user` is set on every page that isn't public. See `src/hooks.server.ts`.

export const load: PageServerLoad = ({ locals }) => ({
	counts: countTrainingData(getDb(), locals.user!.id)
});

export const actions: Actions = {
	async default({ request, cookies }) {
		const form = await request.formData();
		const choice = CHOICES.find(({ value }) => value === form.get('whatToClear'));
		const isConfirmed = isConfirmationWord(String(form.get('confirmation') ?? ''));
		if (!choice || !isConfirmed) {
			return fail(400, {
				problems: {
					whatToClear: choice ? undefined : 'Choose what to clear.',
					confirmation: isConfirmed ? undefined : `Type "${CONFIRMATION_WORD}" to confirm.`
				}
			});
		}

		const result = clearTrainingData(getDb(), cookies, choice.value);
		if ('notSignedIn' in result) redirect(303, '/sign-in');
		return { cleared: choice.value };
	}
};
