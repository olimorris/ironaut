/** How a workout's date and sets are written on the history screens. */

import type { WorkoutSet } from '#lib/history/index.ts';
import { formatKg, type WeightUnit } from '#lib/weight.ts';

// A session's date is already the date where the person was, so no time zone may shift it.
const dateFormat = new Intl.DateTimeFormat('en-GB', {
	weekday: 'short',
	day: 'numeric',
	month: 'short',
	year: 'numeric',
	timeZone: 'UTC'
});

/** Writes a YYYY-MM-DD date for a person, such as "Thu, 31 Dec 2026". */
export const formatDate = (date: string) => dateFormat.format(new Date(date));

const count = (amount: number, one: string) => `${amount} ${one}${amount === 1 ? '' : 's'}`;

/** A set's weight and full reps, such as "60 kg × 8 reps". */
export const describeLift = ({ weightKg, fullReps }: WorkoutSet, unit: WeightUnit) =>
	`${formatKg(weightKg, unit)} × ${count(fullReps, 'rep')}`;

/** What else there is to say about a set. Empty for a plain working set. */
export function describeExtras(set: WorkoutSet): string {
	const extras = [];
	if (set.partialReps > 0) extras.push(count(set.partialReps, 'partial'));
	if (set.restPauseReps > 0) extras.push(count(set.restPauseReps, 'rest-pause rep'));
	if (set.isWarmup) extras.push('Warm-up');
	if (set.reachedFailure) extras.push('Reached failure');
	return extras.join(' · ');
}
