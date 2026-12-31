import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { errorReply, signInFirst } from '#lib/server/equipment/requests.ts';
import { replayProposal } from '#lib/server/preview/index.ts';
import { parseWholeNumber } from '#lib/server/setups/http.ts';
import type { RequestHandler } from './$types';

// Ironaut doesn't store a person's unit yet, so everyone sees kg. Once it does, pass theirs instead.
const UNIT = 'kg';

export const GET: RequestHandler = ({ locals, params }) => {
	if (!locals.user) return signInFirst();
	const id = parseWholeNumber(params.id);
	const replay = id && replayProposal(getDb(), locals.user.id, id, UNIT);
	return replay ? json(replay) : errorReply(404, 'No such proposal');
};
