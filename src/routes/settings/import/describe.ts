// The words and lists the import page works out from the file it has read.

import type { LeftOut, StrongWorkout } from '#lib/strong/index.ts';

/** Such as "1 set" or "1,500 workouts". */
export const count = (amount: number, noun: string) =>
	`${amount.toLocaleString('en-GB')} ${noun}${amount === 1 ? '' : 's'}`;

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });

/** "2026-11-28" as "28 Nov 2026". */
export const formatDate = (date: string) => dateFormat.format(new Date(`${date}T00:00:00Z`));

/** Each exercise name in the file with how many sets it has, in the order the file has them. */
export function exerciseNames(workouts: readonly StrongWorkout[]) {
	const sets = new Map<string, number>();
	for (const workout of workouts) {
		for (const exercise of workout.exercises) {
			sets.set(exercise.name, (sets.get(exercise.name) ?? 0) + exercise.sets.length);
		}
	}
	return [...sets].map(([name, count]) => ({ name, sets: count }));
}

export function heaviestKg(workouts: readonly StrongWorkout[]) {
	let heaviest = 0;
	for (const workout of workouts) {
		for (const { sets } of workout.exercises) {
			for (const { weightKg } of sets) heaviest = Math.max(heaviest, weightKg);
		}
	}
	return heaviest;
}

/** A line for each kind of thing in the file that Ironaut doesn't keep. */
export function describeLeftOut(leftOut: LeftOut): string[] {
	const lines: [amount: number, line: string][] = [
		[
			leftOut.distanceOrTimeSets,
			`${count(leftOut.distanceOrTimeSets, 'set')} with only a distance or a time, because ` +
				'Ironaut counts reps'
		],
		[leftOut.restTimerRows, count(leftOut.restTimerRows, 'rest timer')],
		[leftOut.noteRows, count(leftOut.noteRows, 'note row')],
		[
			leftOut.dropSetMarks,
			`The drop set mark on ${count(leftOut.dropSetMarks, 'set')}, which count as working sets`
		],
		[leftOut.distances, `The distance on ${count(leftOut.distances, 'other set')}`],
		[leftOut.times, `The time on ${count(leftOut.times, 'other set')}`],
		[leftOut.setNotes, `The notes on ${count(leftOut.setNotes, 'set')}`],
		[leftOut.workoutNotes, `The notes on ${count(leftOut.workoutNotes, 'workout')}`],
		[leftOut.rpes, `The RPE of ${count(leftOut.rpes, 'set')}`]
	];
	return lines.filter(([amount]) => amount > 0).map(([, line]) => line);
}
