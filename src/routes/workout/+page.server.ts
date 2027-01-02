import { getDb } from '#lib/server/db/index.ts';
import { listEquipment } from '#lib/server/equipment/index.ts';
import { readPlates } from '#lib/server/equipment/plates.ts';
import { listUserExercises } from '#lib/server/exercises/index.ts';
import { readHistory } from '#lib/server/history/index.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import type { PageServerLoad } from './$types';

// `locals.user` is set on every page that isn't public. See `src/hooks.server.ts`.

/**
 * What the device works out targets from. The setup isn't here, because a workout keeps the one it
 * started with, which is on the device.
 */
export const load: PageServerLoad = ({ locals }) => {
	const db = getDb();
	const userId = locals.user!.id;
	return {
		accountId: userId,
		weightUnit: weightUnit(db, userId),
		equipment: listEquipment(db, userId),
		platesKg: readPlates(db, userId),
		exercises: listUserExercises(db, userId),
		// All of it, because rules can count back through any number of sessions.
		history: readHistory(db, userId, { from: '0000-01-01', to: '9999-12-31' })
	};
};
