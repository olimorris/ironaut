import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { signInFirst } from '#lib/server/equipment/requests.ts';
import { currentRevision } from '#lib/server/setups/index.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	if (!locals.user) return signInFirst();
	return json(currentRevision(getDb(), locals.user.id));
};
