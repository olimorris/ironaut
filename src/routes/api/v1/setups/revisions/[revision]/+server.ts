import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { errorReply, signInFirst } from '#lib/server/equipment/requests.ts';
import { parseWholeNumber } from '#lib/server/setups/http.ts';
import { readRevision } from '#lib/server/setups/index.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals, params }) => {
	if (!locals.user) return signInFirst();
	const number = parseWholeNumber(params.revision);
	const revision = number && readRevision(getDb(), locals.user.id, number);
	return revision ? json(revision) : errorReply(404, 'No such revision');
};
