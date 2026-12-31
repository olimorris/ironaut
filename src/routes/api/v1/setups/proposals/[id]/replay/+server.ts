import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { errorReply, signInFirst } from '#lib/server/equipment/requests.ts';
import { replayProposal } from '#lib/server/preview/index.ts';
import { parseWholeNumber } from '#lib/server/setups/http.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals, params }) => {
	if (!locals.user) return signInFirst();
	const id = parseWholeNumber(params.id);
	const replay =
		id && replayProposal(getDb(), locals.user.id, id, weightUnit(getDb(), locals.user.id));
	return replay ? json(replay) : errorReply(404, 'No such proposal');
};
