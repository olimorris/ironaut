import { randomUUID } from 'node:crypto';
import { fail } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import {
	createCustomExercise,
	listUserExercises,
	updateCustomExercise,
	type FieldError
} from '#lib/server/exercises/index.ts';
import type { Actions, PageServerLoad } from './$types';

// The hook in `src/hooks.server.ts` sends anyone who isn't signed in away, so there's a user here.

export const load: PageServerLoad = ({ locals }) => {
	const exercises = listUserExercises(getDb(), locals.user!.id);
	return {
		exercises: exercises.sort((a, b) => a.name.localeCompare(b.name)),
		// Sent with the add form, so that sending it twice adds one exercise.
		newRequestId: randomUUID()
	};
};

/** What's wrong with each field, by its name. */
function refuse(errors: FieldError[]) {
	const problems: Record<string, string> = {};
	for (const { path, message } of errors) {
		problems[path] = path === 'mainMuscles' ? 'Pick at least one muscle' : message;
	}
	return fail(400, { problems });
}

function change(userId: number, form: FormData, changes: { name: string } | { isHidden: boolean }) {
	const result = updateCustomExercise(getDb(), userId, String(form.get('id')), changes);
	if ('errors' in result) return refuse(result.errors);
	if ('notFound' in result) return fail(404, { problems: { id: 'No such exercise' } });
	return { name: result.exercise.name };
}

export const actions: Actions = {
	async add({ request, locals }) {
		const form = await request.formData();
		const result = createCustomExercise(getDb(), locals.user!.id, {
			requestId: form.get('requestId') ?? undefined,
			name: form.get('name') ?? undefined,
			equipment: form.get('equipment') ?? undefined,
			mainMuscles: form.getAll('mainMuscles'),
			secondaryMuscles: form.getAll('secondaryMuscles')
		});
		if ('errors' in result) return refuse(result.errors);
		return { name: result.exercise.name };
	},

	async rename({ request, locals }) {
		const form = await request.formData();
		return change(locals.user!.id, form, { name: String(form.get('name') ?? '') });
	},

	async setHidden({ request, locals }) {
		const form = await request.formData();
		return change(locals.user!.id, form, { isHidden: form.get('isHidden') === 'true' });
	}
};
