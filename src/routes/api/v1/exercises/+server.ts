import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { badInput, readJson } from '#lib/server/exercises/http.ts';
import { createCustomExercise, searchUserExercises } from '#lib/server/exercises/index.ts';
import { parseInput, searchSchema } from '#lib/server/exercises/input.ts';
import type { RequestHandler } from './$types';

// The hook in `src/hooks.server.ts` answers 401 when nobody's signed in, so there's a user here.

export const GET: RequestHandler = ({ url, locals }) => {
	const parsed = parseInput(searchSchema, Object.fromEntries(url.searchParams));
	if ('errors' in parsed) return badInput(parsed.errors);

	const exercises = searchUserExercises(getDb(), locals.user!.id, parsed.value.q);
	return json({ exercises });
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const read = await readJson(request);
	if ('reply' in read) return read.reply;

	const result = createCustomExercise(getDb(), locals.user!.id, read.body);
	if ('errors' in result) return badInput(result.errors);

	const status = result.isNew ? 201 : 200;
	return json({ exercise: result.exercise }, { status });
};
