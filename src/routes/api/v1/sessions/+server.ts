import { json } from '@sveltejs/kit';
import { readHistoryFilter, readWorkoutSession } from '#lib/history/index.ts';
import { getDb } from '#lib/server/db/index.ts';
import { badInput, readJson, signInFirst } from '#lib/server/equipment/requests.ts';
import { addSession, readHistory } from '#lib/server/history/index.ts';
import { refuseIfLoggedByAnother } from '#lib/server/history/replies.ts';
import type { RequestHandler } from './$types';

/** Takes `?from=2026-12-01&to=2026-12-31` or `?exercise=bench-press`. */
export const GET: RequestHandler = ({ locals, url }) => {
	if (!locals.user) return signInFirst();
	const filter = readHistoryFilter(Object.fromEntries(url.searchParams));
	if ('problem' in filter) return badInput(filter.problem);

	return json({ sessions: readHistory(getDb(), locals.user.id, filter.value) });
};

/** Answers 201, or 200 with the stored session if this ID was sent before. */
export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return signInFirst();
	const refusal = refuseIfLoggedByAnother(request, locals.user.id);
	if (refusal) return refusal;
	const body = await readJson(request);
	if ('refusal' in body) return body.refusal;
	const input = readWorkoutSession(body.value);
	if ('problem' in input) return badInput(input.problem);

	const { session, isNew } = addSession(getDb(), locals.user.id, input.value);
	return json(session, { status: isNew ? 201 : 200 });
};
