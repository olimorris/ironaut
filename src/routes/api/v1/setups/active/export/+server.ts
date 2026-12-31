import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { errorReply, signInFirst } from '#lib/server/equipment/requests.ts';
import { exportActiveSetup } from '#lib/server/setups/export.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	if (!locals.user) return signInFirst();

	const file = exportActiveSetup(getDb(), locals.user.id);
	if (!file) {
		return errorReply(409, "This version of Ironaut can't read the format your setup is saved in.");
	}
	return json(file, {
		headers: { 'content-disposition': 'attachment; filename="ironaut-setup.json"' }
	});
};
