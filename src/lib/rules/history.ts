import { isSameWeight } from './available-weights';

/** One set a person logged. */
export type LoggedSet = {
	exercise: string;
	equipment: string;
	/** The exercise's place in the workout, from 1. All sets of one exercise there share it. */
	position: number;
	isWarmup: boolean;
	weightKg: number;
	fullReps: number;
	/** Recorded for the person to see. Rules never count these. */
	partialReps?: number;
	/** Recorded for the person to see. Rules never count these. */
	restPauseReps?: number;
};

export type PastSession = { sets: readonly LoggedSet[] };

/** Which sets to look for in the history. */
export type ExercisePlace = Pick<LoggedSet, 'exercise' | 'equipment' | 'position'>;

/** What a person did for one exercise in one session. */
export type SessionResult = {
	/** The heaviest working set. */
	weightKg: number;
	/** The full reps of each working set at `weightKg`. Lighter sets are left out. */
	fullReps: number[];
};

/** Results for the exercise and equipment in any place in the workout, in the history's order. */
export function resultsInAnyPlace(
	history: readonly PastSession[],
	place: ExercisePlace
): SessionResult[] {
	return history.flatMap((session) => {
		const sets = workingSets(session, place);
		// Someone can do an exercise twice in a workout. Prefer this place, or else the last one.
		const positions = sets.map((set) => set.position);
		const position = positions.includes(place.position) ? place.position : Math.max(...positions);
		return toResults(sets.filter((set) => set.position === position));
	});
}

/** How many declines in a row there have been, counting back from the latest comparable session. */
export function countDeclines(history: readonly PastSession[], place: ExercisePlace): number {
	const comparableResults = history.flatMap((session) =>
		toResults(workingSets(session, place).filter((set) => set.position === place.position))
	);
	let declines = 0;
	for (let index = comparableResults.length - 1; index > 0; index--) {
		if (!isDecline(comparableResults[index - 1], comparableResults[index])) {
			break;
		}
		declines++;
	}
	return declines;
}

/** How many sessions in a row used the latest session's weight. */
export function countSessionsAtLatestWeight(results: readonly SessionResult[]): number {
	const newestFirst = results.toReversed();
	const firstOtherWeight = newestFirst.findIndex(
		(result) => !isSameWeight(result.weightKg, newestFirst[0].weightKg)
	);
	return firstOtherWeight === -1 ? newestFirst.length : firstOtherWeight;
}

function workingSets(session: PastSession, place: ExercisePlace): LoggedSet[] {
	return session.sets.filter(
		(set) => !set.isWarmup && set.exercise === place.exercise && set.equipment === place.equipment
	);
}

/** One result, or none when there are no sets. */
function toResults(sets: readonly LoggedSet[]): SessionResult[] {
	if (sets.length === 0) {
		return [];
	}
	const weightKg = Math.max(...sets.map((set) => set.weightKg));
	const setsAtWeight = sets.filter((set) => isSameWeight(set.weightKg, weightKg));
	return [{ weightKg, fullReps: setsAtWeight.map((set) => set.fullReps) }];
}

function isDecline(previous: SessionResult, current: SessionResult): boolean {
	if (isSameWeight(current.weightKg, previous.weightKg)) {
		return total(current.fullReps) < total(previous.fullReps);
	}
	return current.weightKg < previous.weightKg;
}

function total(reps: readonly number[]): number {
	return reps.reduce((sum, count) => sum + count, 0);
}
