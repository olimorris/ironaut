import { redirect } from '@sveltejs/kit';
import { endSession } from '#lib/server/auth/sessions.ts';
import { getDb, type Db } from '#lib/server/db/index.ts';
import { listEquipment } from '#lib/server/equipment/index.ts';
import { readPlates } from '#lib/server/equipment/plates.ts';
import { listUserExercises } from '#lib/server/exercises/index.ts';
import { readHistory } from '#lib/server/history/index.ts';
import { currentRevision } from '#lib/server/setups/index.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import { dayNameReader } from './history/names.server.ts';
import type { Actions, PageServerLoad } from './$types';

// `locals.user` is set on every page that isn't public. See `src/hooks.server.ts`.

/** Today has to open and say so when the setup is broken, which `dayNameReader` can't read. */
function safeDayNameReader(db: Db, userId: number): ReturnType<typeof dayNameReader> {
	try {
		return dayNameReader(db, userId);
	} catch (error) {
		console.warn("Couldn't name past workouts from the setup", error);
		return ({ setupDay }) => setupDay;
	}
}

export const load: PageServerLoad = ({ locals }) => {
	const db = getDb();
	const userId = locals.user!.id;
	const readAt = new Date().toISOString();
	const { revision, setup } = currentRevision(db, userId);
	const dayName = safeDayNameReader(db, userId);
	return {
		accountId: userId,
		readAt,
		received: { revision, setup },
		// What the targets are worked out from.
		weightUnit: weightUnit(db, userId),
		equipment: listEquipment(db, userId),
		platesKg: readPlates(db, userId),
		exercises: listUserExercises(db, userId),
		history: readHistory(db, userId, { from: '0000-01-01', to: '9999-12-31' }).map((session) => ({
			...session,
			dayName: dayName(session)
		}))
	};
};

export const actions: Actions = {
	signOut({ cookies }) {
		endSession(getDb(), cookies);
		redirect(303, '/sign-in');
	}
};
