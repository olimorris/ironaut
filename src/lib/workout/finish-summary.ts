// What the Finish screen says about a workout. It's worked out on the device, once, when the workout
// ends, so the screen doesn't change after that. See the ADR on the Finish screen in docs/adr.

import type { SessionWithSets, WorkoutSession, WorkoutSet } from '#lib/history/index.ts';
import type { ExerciseInDay, Setup } from '#lib/setup/index.ts';
import { fieldNumber, type WeightUnit } from '#lib/weight.ts';
import type { WorkoutData } from './active-workout.svelte.ts';
import { findLastSets } from './last-results.ts';
import type { WorkoutOffer } from './offer.ts';
import { equipmentFor, targetFor } from './targets.ts';

export type Comparison =
	'Beat last time' | 'Same as last time' | 'Below last time' | 'No earlier result';

export interface FinishSummary {
	title: string;
	/** How long it took, and how many exercises beat last time. */
	subtitle: string;
	unit: WeightUnit;
	/** One for each exercise and equipment with a working set done, in the workout's order. */
	rows: FinishRow[];
	/** Set if the workout can be saved to the setup. */
	offer: { id: string; label: string } | null;
}

export interface FinishRow {
	key: string;
	name: string;
	/** Only set if the exercise was done on more than one piece of equipment. */
	equipmentName: string | null;
	/** Today's best set, such as "100 × 5". */
	today: string;
	comparison: Comparison;
	/** The next target, written as `today` is. */
	next: string;
}

/** An exercise as it was in the workout, with the sets done as it. */
export interface DoneInWorkout {
	/** Its planned place, from 1. */
	position: number;
	/** The entry its rep range and rules came from. After a swap, it's the replaced one's. */
	programmed: ExerciseInDay;
	sets: readonly WorkoutSet[];
}

type Result = Pick<WorkoutSet, 'weightKg' | 'fullReps'>;

/** An exercise on a piece of equipment, which gets one row. */
interface Lift {
	exercise: string;
	equipment: string;
	/** Where it was first done in this workout, which a swap can make different from its own place. */
	position: number;
	programmed: ExerciseInDay;
	sets: WorkoutSet[];
}

/**
 * Positive if `a` is the better set: the heavier one, or at the same weight the one with more full
 * reps. Weights are compared as the person sees them, so that two that look the same count as the same.
 */
const compareSets = (a: Result, b: Result, unit: WeightUnit) =>
	fieldNumber(a.weightKg, unit) - fieldNumber(b.weightKg, unit) || a.fullReps - b.fullReps;

/** Undefined if there are no sets. */
export const findBestSet = <T extends Result>(
	sets: readonly T[],
	unit: WeightUnit
): T | undefined => sets.toSorted((a, b) => compareSets(b, a, unit))[0];

export function compareWithLast(
	today: Result,
	last: Result | undefined,
	unit: WeightUnit
): Comparison {
	if (!last) return 'No earlier result';
	const difference = compareSets(today, last, unit);
	if (difference === 0) return 'Same as last time';
	return difference > 0 ? 'Beat last time' : 'Below last time';
}

/** From the start of the workout to the last set done in it. */
export function describeDuration(
	startedAt: string,
	sets: readonly Pick<WorkoutSet, 'completedAt'>[]
): string {
	const lastDoneAt = Math.max(...sets.map(({ completedAt }) => Date.parse(completedAt)));
	const minutes = Math.floor((lastDoneAt - Date.parse(startedAt)) / 60_000);
	// Also if the device's clock went back during the workout.
	if (!(minutes >= 1)) return 'Less than a minute';

	const count = (number: number, word: string) => `${number} ${word}${number === 1 ? '' : 's'}`;
	const hours = Math.floor(minutes / 60);
	const parts = [
		...(hours > 0 ? [count(hours, 'hour')] : []),
		...(minutes % 60 > 0 ? [count(minutes % 60, 'minute')] : [])
	];
	return parts.join(' ');
}

/** Such as "100 × 5", in the unit that the column heading names. With no weight, such as "7 reps". */
export function describeResult(weightKg: number, reps: number, unit: WeightUnit): string {
	const weight = fieldNumber(weightKg, unit);
	if (weight !== 0) return `${weight} × ${reps}`;
	return reps === 1 ? '1 rep' : `${reps} reps`;
}

/**
 * Returns null if no working set was done, because there's nothing to show.
 *
 * @param done in the workout's order
 * @param history every session known, which may have this one
 */
export function summarizeWorkout(
	{ session, setup, dayName }: { session: WorkoutSession; setup: Setup; dayName: string },
	done: readonly DoneInWorkout[],
	history: readonly SessionWithSets[],
	data: WorkoutData,
	offer?: WorkoutOffer
): FinishSummary | null {
	const lifts = groupByLift(done);
	if (lifts.length === 0) return null;

	const { weightUnit: unit } = data;
	const others = history.filter(({ id }) => id !== session.id);
	const earlier = others.filter(({ startedAt }) => startedAt < session.startedAt);
	const sets = done.flatMap((exercise) => exercise.sets);
	// What the next workout will have to go on.
	const withToday = [...others, { ...session, sets }].sort((a, b) =>
		a.startedAt.localeCompare(b.startedAt)
	);

	const rows = lifts.map((lift): FinishRow => {
		const { exercise, equipment } = lift;
		// A swapped-in exercise that isn't in the setup keeps what it took over from the replaced one.
		const { position, programmed } = findOwnPlace(setup, session.setupDay, exercise) ?? lift;
		const best = findBestSet(lift.sets, unit)!;
		const lastBest = findBestSet(findLastSets(earlier, exercise, equipment).working, unit);
		const target = targetFor(
			{ ...programmed, exercise },
			position,
			setup.progression,
			equipmentFor(exercise, data, withToday, equipment),
			withToday
		);
		const isOnSeveral = lifts.filter((other) => other.exercise === exercise).length > 1;
		return {
			key: `${exercise} ${equipment}`,
			name: data.exercises.find(({ id }) => id === exercise)?.name ?? 'Unknown exercise',
			equipmentName: isOnSeveral
				? (data.equipment.find(({ id }) => id === equipment)?.name ?? 'Other equipment')
				: null,
			today: describeResult(best.weightKg, best.fullReps, unit),
			comparison: compareWithLast(best, lastBest, unit),
			next: target ? describeResult(target.weightKg, target.aimReps, unit) : 'No target yet'
		};
	});

	const beaten = rows.filter(({ comparison }) => comparison === 'Beat last time').length;
	const exercises = rows.length === 1 ? 'exercise' : 'exercises';
	const beatenSentence =
		beaten > 0 ? ` You beat last time on ${beaten} of ${rows.length} ${exercises}.` : '';
	return {
		title: `${dayName} done`,
		subtitle: `${describeDuration(session.startedAt, sets)}.${beatenSentence}`,
		unit,
		rows,
		offer: offer
			? {
					id: offer.id,
					label: offer.day ? `Update ${offer.day.name}` : 'Save as a new workout'
				}
			: null
	};
}

/**
 * Where the setup has an exercise, which is where the next workout starts it, whatever was swapped or
 * skipped in this one. The day being trained comes first, then the others. Undefined if it has none.
 */
function findOwnPlace(setup: Setup, setupDay: string, exerciseId: string) {
	const { days } = setup.programme;
	const trainedDay = Object.hasOwn(days, setupDay) ? [days[setupDay]] : [];
	return [...trainedDay, ...Object.values(days)]
		.flatMap(({ exercises }) =>
			exercises.map((programmed, index) => ({ position: index + 1, programmed }))
		)
		.find(({ programmed }) => programmed.exercise === exerciseId);
}

/** The working sets done, by exercise and equipment, in the order each first appears. */
function groupByLift(done: readonly DoneInWorkout[]): Lift[] {
	const lifts = new Map<string, Lift>();
	for (const { position, programmed, sets } of done) {
		for (const set of sets) {
			if (set.isWarmup) continue;
			const { exercise, equipment } = set;
			const key = `${exercise} ${equipment}`;
			const lift = lifts.get(key) ?? { exercise, equipment, position, programmed, sets: [] };
			lift.sets.push(set);
			lifts.set(key, lift);
		}
	}
	return [...lifts.values()];
}
