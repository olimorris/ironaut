import { json } from '@sveltejs/kit';
import { readWorkoutSet } from '#lib/history/index.ts';
import { getDb } from '#lib/server/db/index.ts';
import { badInput, errorReply, readJson, signInFirst } from '#lib/server/equipment/requests.ts';
import { addSet } from '#lib/server/history/index.ts';
import type { RequestHandler } from './$types';

/**
 * Answers 201, or 200 with the stored set if this ID was sent before. A 409 always means that the
 * set's session isn't stored for this person, so the device can send the session and try again.
 */
export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return signInFirst();
	const body = await readJson(request);
	if ('refusal' in body) return body.refusal;
	const input = readWorkoutSet(body.value);
	if ('problem' in input) return badInput(input.problem);

	const result = addSet(getDb(), locals.user.id, input.value);
	if ('missingSessionId' in result) {
		return errorReply(
			409,
			"This set's session isn't stored. Send the session, then the set again."
		);
	}
	return json(result.set, { status: result.isNew ? 201 : 200 });
};
