import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { badInput, errorReply, readJson, signInFirst } from '#lib/server/equipment/requests.ts';
import { receiveEdit } from '#lib/server/history/from-device.ts';
import { readSetVersions } from '#lib/server/history/index.ts';
import {
	refuseAsCleared,
	refuseIfLoggedByAnother,
	sendSessionFirst
} from '#lib/server/history/replies.ts';
import { readSetEdit } from '#lib/server/history/set-edit.ts';
import type { RequestHandler } from './$types';

/**
 * A set's edit log, from `?set=<the set's ID>`. The version in use comes first. Someone else's set
 * gets the same answer as one that doesn't exist.
 */
export const GET: RequestHandler = ({ locals, url }) => {
	if (!locals.user) return signInFirst();
	const setId = url.searchParams.get('set');
	if (!setId) return badInput({ field: 'set', message: 'set is missing.' });

	const versions = readSetVersions(getDb(), locals.user.id, setId);
	if (!versions) return errorReply(404, 'No such set');
	return json({ versions });
};

/**
 * Corrects, removes or puts back a set. Answers 201, or 200 if this edit was sent before. The reply
 * is the set as it is now, which differs from the edit if a later one is already stored. A 409 means
 * the same as it does when sending a set.
 */
export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return signInFirst();
	const refusal = refuseIfLoggedByAnother(request, locals.user.id);
	if (refusal) return refusal;
	const body = await readJson(request);
	if ('refusal' in body) return body.refusal;
	const input = readSetEdit(body.value);
	if ('problem' in input) return badInput(input.problem);

	const result = receiveEdit(getDb(), locals.user.id, input.value);
	if ('clearedAt' in result) return refuseAsCleared(result.clearedAt, 'editedAt');
	if ('missingSessionId' in result) return sendSessionFirst();
	const { set, isRemoved, isNew } = result;
	return json({ set, isRemoved }, { status: isNew ? 201 : 200 });
};
