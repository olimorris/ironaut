import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { signInFirst } from '#lib/server/equipment/requests.ts';
import { readOfflineDownload } from '#lib/server/offline/index.ts';
import type { RequestHandler } from './$types';

/** What the app keeps on the device, so that workouts can be done without a connection. */
export const GET: RequestHandler = ({ locals }) => {
	if (!locals.user) return signInFirst();
	return json(readOfflineDownload(getDb(), locals.user.id));
};
