/** What the list of past workouts needs from the server. It's shown beside an opened workout too. */

import type { SessionWithSets } from '#lib/history/index.ts';
import type { Db } from '#lib/server/db/index.ts';
import { listUserExercises } from '#lib/server/exercises/index.ts';
import { readHistory } from '#lib/server/history/index.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import { dayNameReader } from './names.server.ts';

export const readAllHistory = (db: Db, userId: number) =>
	readHistory(db, userId, { from: '0000-01-01', to: '9999-12-31' });

/** `history` is every session, read at `readAt`. `filterId` is the exercise to show, if only one. */
export function listData(
	db: Db,
	userId: number,
	history: SessionWithSets[],
	readAt: string,
	filterId: string | null
) {
	// Newest first, leaving out those with no set left in them.
	const workouts = history.filter(({ sets }) => sets.length > 0).reverse();
	const dayName = dayNameReader(db, userId);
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
}
