import { getDb, type Db } from '#lib/server/db/index.ts';
import { listUserExercises } from '#lib/server/exercises/index.ts';
import { readHistory } from '#lib/server/history/index.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import { dayNameReader, exerciseNameReader } from './names.server.ts';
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
	const workouts = pastWorkouts(db, userId);
	const dayName = dayNameReader(db, userId);
	const exerciseName = exerciseNameReader(db, userId);

	const doneIds = new Set(workouts.flatMap(({ sets }) => sets.map((set) => set.exercise)));
	const filter = url.searchParams.get('exercise');
	const shown = filter
		? workouts.filter(({ sets }) => sets.some((set) => set.exercise === filter))
		: workouts;

	return {
		weightUnit: weightUnit(db, userId),
		hasWorkouts: workouts.length > 0,
		// A hidden exercise was still done, so it can still be picked here.
		exercises: listUserExercises(db, userId)
			.filter(({ id }) => doneIds.has(id))
			.map((exercise) => ({ ...exercise, isHidden: false }))
			.sort((a, b) => a.name.localeCompare(b.name)),
		filter: filter ? { id: filter, name: exerciseName(filter) } : null,
		workouts: shown.map((workout) => ({
			id: workout.id,
			date: workout.date,
			dayName: dayName(workout),
			exerciseNames: [...new Set(workout.sets.map((set) => set.exercise))].map(exerciseName),
			filteredSets: workout.sets.filter((set) => set.exercise === filter)
		}))
	};
};
