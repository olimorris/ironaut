import { getDb } from '#lib/server/db/index.ts';
import { listEquipment } from '#lib/server/equipment/index.ts';
import { listUserExercises } from '#lib/server/exercises/index.ts';
import { readHistory } from '#lib/server/history/index.ts';
import { currentRevision } from '#lib/server/setups/index.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import type { PageServerLoad } from './$types';

// `locals.user` is set on every page that isn't public. See `src/hooks.server.ts`.

/** What Today is shown from, and what the device works out targets from. */
export const load: PageServerLoad = ({ locals }) => {
	const db = getDb();
	const userId = locals.user!.id;
	const readAt = new Date().toISOString();
	const { revision, setup } = currentRevision(db, userId);
	return {
		accountId: userId,
		readAt,
		received: { revision, setup },
		weightUnit: weightUnit(db, userId),
		equipment: listEquipment(db, userId),
		exercises: listUserExercises(db, userId),
		// All of it, because rules can count back through any number of sessions.
		history: readHistory(db, userId, { from: '0000-01-01', to: '9999-12-31' })
	};
};
