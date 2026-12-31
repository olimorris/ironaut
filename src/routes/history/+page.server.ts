import { getDb, type Db } from '#lib/server/db/index.ts';
import { listUserExercises } from '#lib/server/exercises/index.ts';
import { readHistory } from '#lib/server/history/index.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import { dayNameReader } from './names.server.ts';
import type { PageServerLoad } from './$types';

// `locals.user` is set on every page that isn't public. See `src/hooks.server.ts`.

const EVERY_DATE = { from: '0000-01-01', to: '9999-12-31' };

/** The person's workouts that have a set left in them, newest first. */
const pastWorkouts = (db: Db, userId: number) =>
	readHistory(db, userId, EVERY_DATE)
		.filter(({ sets }) => sets.length > 0)
		.reverse();

export const load: PageServerLoad = ({ locals, url }) => {
	const db = getDb();
	const userId = locals.user!.id;
	const readAt = new Date().toISOString();
	const workouts = pastWorkouts(db, userId);
	const dayName = dayNameReader(db, userId);

	const filterId = url.searchParams.get('exercise');
	const shown = filterId
		? workouts.filter(({ sets }) => sets.some((set) => set.exercise === filterId))
		: workouts;

	return {
		accountId: userId,
		readAt,
		weightUnit: weightUnit(db, userId),
		hasWorkouts: workouts.length > 0,
		doneExerciseIds: [...new Set(workouts.flatMap(({ sets }) => sets.map((set) => set.exercise)))],
		exercises: listUserExercises(db, userId),
		filterId,
		// With every set, so that the page can add what's still on the device.
		workouts: shown.map((workout) => ({ ...workout, dayName: dayName(workout) }))
	};
};
