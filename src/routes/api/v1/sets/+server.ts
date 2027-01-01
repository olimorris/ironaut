import { json } from '@sveltejs/kit';
import { readWorkoutSet } from '#lib/history/index.ts';
import { getDb } from '#lib/server/db/index.ts';
import { badInput, readJson, signInFirst } from '#lib/server/equipment/requests.ts';
import { receiveSet } from '#lib/server/history/from-device.ts';
import {
	refuseAsCleared,
	refuseIfLoggedByAnother,
	sendSessionFirst
} from '#lib/server/history/replies.ts';
import type { RequestHandler } from './$types';

/**
 * Answers 201, or 200 with the stored set if this ID was sent before. A 409 always means that the
 * set's session isn't stored for this person, so the device can send the session and try again. If the
 * person has removed the set since, the reply also has `isRemoved: true`.
 */
export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return signInFirst();
	const refusal = refuseIfLoggedByAnother(request, locals.user.id);
	if (refusal) return refusal;
	const body = await readJson(request);
	if ('refusal' in body) return body.refusal;
	const input = readWorkoutSet(body.value);
	if ('problem' in input) return badInput(input.problem);

	const result = receiveSet(getDb(), locals.user.id, input.value);
	if ('clearedAt' in result) return refuseAsCleared(result.clearedAt, 'completedAt');
	if ('missingSessionId' in result) return sendSessionFirst();
	const reply = result.isRemoved ? { ...result.set, isRemoved: true } : result.set;
	return json(reply, { status: result.isNew ? 201 : 200 });
};
