import { getDb } from '#lib/server/db/index.ts';
import { listData, readAllHistory } from './list.server.ts';
import type { PageServerLoad } from './$types';

// `locals.user` is set on every page that isn't public. See `src/hooks.server.ts`.

export const load: PageServerLoad = ({ locals, url }) => {
	const db = getDb();
	const userId = locals.user!.id;
	const readAt = new Date().toISOString();
	return listData(db, userId, readAllHistory(db, userId), readAt, url.searchParams.get('exercise'));
};
