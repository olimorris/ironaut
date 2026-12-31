import type { LoggedSet, PastSession } from '../rules';
import type { SessionWithSets, WorkoutSet } from './index';

/**
 * Turns history into what `nextTarget` takes. Sessions can be in any order, so a device can add ones
 * it hasn't sent yet. The rule engine needs them oldest first, and can't tell if they aren't.
 */
export function toPastSessions(sessions: readonly SessionWithSets[]): PastSession[] {
	return sessions
		.toSorted((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
		.map(({ sets }) => ({ sets: sets.map(toLoggedSet) }));
}

function toLoggedSet(set: WorkoutSet): LoggedSet {
	return {
		exercise: set.exercise,
		equipment: set.equipment,
		position: set.position,
		isWarmup: set.isWarmup,
		weightKg: set.weightKg,
		fullReps: set.fullReps,
		partialReps: set.partialReps,
		restPauseReps: set.restPauseReps
	};
}
