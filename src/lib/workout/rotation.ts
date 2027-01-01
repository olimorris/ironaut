import type { Programme } from '#lib/setup/index.ts';

/**
 * The `setupDay` of a workout started with no exercises. It's in people's history, and History shows
 * it as the workout's name, so it can't change.
 */
export const UNPLANNED_WORKOUT_DAY = 'Unplanned workout';

/**
 * The day after the last one done, or the first day if there's none or it's no longer in the setup.
 * Unplanned workouts are skipped, unless the setup has a day with that key.
 *
 * @param allDaysDone the day of each past session, oldest first
 */
export function nextDay(
	{ rotation, days = {} }: Pick<Programme, 'rotation'> & Partial<Pick<Programme, 'days'>>,
	allDaysDone: readonly string[]
) {
	const isDayInSetup =
		rotation.includes(UNPLANNED_WORKOUT_DAY) || Object.hasOwn(days, UNPLANNED_WORKOUT_DAY);
	const daysDone = isDayInSetup
		? allDaysDone
		: allDaysDone.filter((day) => day !== UNPLANNED_WORKOUT_DAY);
	const lastDone = daysDone.at(-1);
	const places = rotation.flatMap((day, place) => (day === lastDone ? [place] : []));
	if (places.length === 0) return rotation[0];

	// A day can be in the rotation twice. The days before it show which of its places this was.
	const matches = places.map((place) => countMatchingDays(rotation, place, daysDone));
	const reached = places[matches.indexOf(Math.max(...matches))];
	return rotation[(reached + 1) % rotation.length];
}

/** How many of the latest days fit the rotation, going back from `place`. At most one full turn. */
function countMatchingDays(
	rotation: readonly string[],
	place: number,
	daysDone: readonly string[]
): number {
	const most = Math.min(rotation.length, daysDone.length);
	let count = 0;
	while (count < most) {
		const expected = rotation[(place - count + rotation.length) % rotation.length];
		if (daysDone[daysDone.length - 1 - count] !== expected) break;
		count++;
	}
	return count;
}

/** Full days between two dates such as '2026-12-31', so the day after a workout has had none. */
export function fullDaysBetween(earlier: string, later: string): number {
	const days = (Date.parse(later) - Date.parse(earlier)) / (24 * 60 * 60 * 1000);
	return Math.max(days - 1, 0);
}

/** The calendar date where the person is, such as '2026-12-31'. */
export function localDate(time: Date): string {
	const month = String(time.getMonth() + 1).padStart(2, '0');
	const day = String(time.getDate()).padStart(2, '0');
	return `${time.getFullYear()}-${month}-${day}`;
}
