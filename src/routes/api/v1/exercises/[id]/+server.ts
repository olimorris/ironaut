import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { badInput, readJson } from '#lib/server/exercises/http.ts';
import { updateCustomExercise } from '#lib/server/exercises/index.ts';
import type { RequestHandler } from './$types';

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
	const read = await readJson(request);
	if ('reply' in read) return read.reply;

	const result = updateCustomExercise(getDb(), locals.user!.id, params.id, read.body);
	if ('errors' in result) return badInput(result.errors);
	if ('notFound' in result) return json({ message: 'No such exercise' }, { status: 404 });

	return json({ exercise: result.exercise });
};
