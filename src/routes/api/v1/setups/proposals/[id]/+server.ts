import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { errorReply, signInFirst } from '#lib/server/equipment/requests.ts';
import { parseWholeNumber } from '#lib/server/setups/http.ts';
import { readProposal } from '#lib/server/setups/index.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals, params }) => {
	if (!locals.user) return signInFirst();
	const id = parseWholeNumber(params.id);
	const proposal = id && readProposal(getDb(), locals.user.id, id);
	return proposal ? json(proposal) : errorReply(404, 'No such proposal');
};
