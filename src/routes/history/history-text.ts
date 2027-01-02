/** How a workout's dates and sets are written on the history screens. */

import type { WorkoutSet } from '#lib/history/index.ts';
import { fieldNumber, formatKg, type WeightUnit } from '#lib/weight.ts';

// A session's date is already the date where the person was, so no time zone may shift it.
const dateFormat = new Intl.DateTimeFormat('en-GB', {
	weekday: 'long',
	day: 'numeric',
	month: 'long',
	year: 'numeric',
	timeZone: 'UTC'
});
const letterFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'narrow', timeZone: 'UTC' });

/** Writes a YYYY-MM-DD date for a person, such as "Saturday 2 January 2027". */
export function formatDate(date: string) {
	// Put together from its parts, because some versions of `Intl` put a comma after the weekday.
	const parts = dateFormat.formatToParts(new Date(date));
	const part = (type: Intl.DateTimeFormatPartTypes) =>
		parts.find((part) => part.type === type)?.value;
	return `${part('weekday')} ${part('day')} ${part('month')} ${part('year')}`;
}

/** The first letter of a date's weekday. */
export const weekdayLetter = (date: string) => letterFormat.format(new Date(date));

const count = (amount: number, one: string) => `${amount} ${one}${amount === 1 ? '' : 's'}`;

/** A set's weight and full reps as shown, such as "100 × 5", or "5 reps" with no weight. */
export const writeLift = ({ weightKg, fullReps }: WorkoutSet, unit: WeightUnit) =>
	weightKg === 0 ? count(fullReps, 'rep') : `${fieldNumber(weightKg, unit)} × ${fullReps}`;

/** As `writeLift`, for a screen reader, such as "100 kg × 5 reps". */
export const describeLift = ({ weightKg, fullReps }: WorkoutSet, unit: WeightUnit) =>
	weightKg === 0
		? count(fullReps, 'rep')
		: `${formatKg(weightKg, unit)} × ${count(fullReps, 'rep')}`;

/** Such as "Warm-up", "To failure" or "Working set". A set can be the first two at once. */
export function describeKind({ isWarmup, reachedFailure }: WorkoutSet): string {
	const kinds = [];
	if (isWarmup) kinds.push('Warm-up');
	if (reachedFailure) kinds.push('To failure');
	return kinds.join(' · ') || 'Working set';
}

/** A set's reps beyond its full ones. Empty if it has none. */
export function describeExtraReps({ partialReps, restPauseReps }: WorkoutSet): string {
	const extras = [];
	if (partialReps > 0) extras.push(count(partialReps, 'partial'));
	if (restPauseReps > 0) extras.push(count(restPauseReps, 'rest-pause rep'));
	return extras.join(' · ');
}
