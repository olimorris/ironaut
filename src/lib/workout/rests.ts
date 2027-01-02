// Which rest follows each set of a workout on one page, and which of its exercises are in a superset.

import { findSupersetRuns } from '#lib/setup/supersets.ts';
import type { ExerciseInDay, Setup } from '#lib/setup/index.ts';
import type { PlannedExercise, PlannedSet } from './storage.ts';

/** For a rest started by hand, and a timer in the setup that gives no length. */
const DEFAULT_REST_SECONDS = 120;

/** The length of the setup's rest timer, or null if its workout screen has none. */
function restTimerSeconds({ screens }: Setup): number | null {
	for (const part of screens.workout) {
		if (part.component === 'timer' && (part.kind ?? 'rest') === 'rest') {
			return part.seconds ?? DEFAULT_REST_SECONDS;
		}
	}
	return null;
}

export const restStartedByHandSeconds = (setup: Setup) =>
	restTimerSeconds(setup) ?? DEFAULT_REST_SECONDS;

/** What an exercise's entry in the setup asks for after its working set of this index, from 0. */
function programmedRestSeconds(
	{ restSeconds }: ExerciseInDay,
	workingSetIndex: number
): number | undefined {
	if (!Array.isArray(restSeconds)) return restSeconds;
	return restSeconds[Math.min(workingSetIndex, restSeconds.length - 1)];
}

/** What's at one place in the workout. It's two exercises after a swap part way through one. */
interface Place {
	position: number;
	programmed: ExerciseInDay;
	workingSetIds: string[];
}

function findPlaces(
	exercises: readonly PlannedExercise[],
	isWarmup: (set: PlannedSet) => boolean
): Place[] {
	const places = new Map<number, Place>();
	for (const { position, programmed, sets } of exercises) {
		const place = places.get(position) ?? { position, programmed, workingSetIds: [] };
		place.workingSetIds.push(...sets.filter((set) => !isWarmup(set)).map(({ id }) => id));
		places.set(position, place);
	}
	return [...places.values()];
}

export interface Rests {
	/** By set ID, for the sets that are followed by a rest. */
	secondsAfterSet: Map<string, number>;
	/** By place in the workout, for those in a superset: the first place of that superset. */
	supersetAtPosition: Map<number, number>;
}

/**
 * `exercises` are in the order on screen, and neighbours there with the same label are a superset. It
 * rests once per round, after the last of its exercises that has a set in that round.
 */
export function findRests(
	setup: Setup,
	exercises: readonly PlannedExercise[],
	isWarmup: (set: PlannedSet) => boolean
): Rests {
	const places = findPlaces(exercises, isWarmup);
	const supersets = findSupersetRuns(places.map(({ programmed }) => programmed))
		.filter(({ indexes }) => indexes.length > 1)
		.map(({ indexes }) => indexes.map((index) => places[index]));
	const supersetAtPosition = new Map(
		supersets.flatMap((members) =>
			members.map(({ position }): [number, number] => [position, members[0].position])
		)
	);

	const timerSeconds = restTimerSeconds(setup);
	const secondsAfterSet = new Map<string, number>();
	for (const place of places) {
		const superset = supersets.find((members) => members.includes(place));
		const laterMembers = superset?.slice(superset.indexOf(place) + 1) ?? [];
		for (const [index, setId] of place.workingSetIds.entries()) {
			const isRoundOver = laterMembers.every(({ workingSetIds }) => workingSetIds.length <= index);
			if (!isRoundOver) continue;
			const seconds = programmedRestSeconds(place.programmed, index) ?? timerSeconds;
			if (seconds) secondsAfterSet.set(setId, seconds);
		}
	}
	return { secondsAfterSet, supersetAtPosition };
}
