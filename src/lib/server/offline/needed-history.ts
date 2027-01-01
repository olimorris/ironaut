// Picks the part of a person's history that a device needs to work out the same targets, next day and
// dates of each workout as it would from all of it.

import type { SessionWithSets, WorkoutSet } from '../../history/index.ts';
import { toPastSessions } from '../../history/index.ts';
import { UNPLANNED_WORKOUT_DAY } from '../../workout/rotation.ts';
import {
	countDeclines,
	countSessionsAtLatestWeight,
	resultsInAnyPlace
} from '../../rules/history.ts';

/** The latest sessions are kept whatever was done in them. The next day and rest days need them. */
const LATEST_SESSIONS = 30;

/**
 * How many sessions to keep for each exercise on each piece of equipment, even if the rules need
 * fewer. The workout screen can show several, and a set can still be undone on the device.
 */
const SESSIONS_PER_LIFT = 10;

/**
 * Whole sessions, oldest first. The rules count back through sessions in a row, with no limit on how
 * many a setup can ask for. So each exercise's sessions go back to where those counts end, and the
 * result doesn't depend on which setup is used.
 *
 * @param history all of it, oldest first
 * @param rotationLength how many days there are in the setup's rotation
 */
export function neededHistory(
	history: readonly SessionWithSets[],
	rotationLength: number
): SessionWithSets[] {
	const trained = history.filter(({ sets }) => sets.length > 0);
	const latestCount = Math.max(LATEST_SESSIONS, rotationLength);
	const needed = new Set(trained.slice(-latestCount));

	// The next day skips unplanned workouts, so any number of them can come after the days it needs.
	const planned = trained.filter(({ setupDay }) => setupDay !== UNPLANNED_WORKOUT_DAY);
	for (const session of planned.slice(-latestCount)) needed.add(session);

	for (const session of latestSessionOfEachExercise(trained)) needed.add(session);
	for (const session of latestSessionOfEachDay(trained)) needed.add(session);
	for (const sessions of sessionsByLift(trained)) {
		for (const session of neededForTargets(sessions)) needed.add(session);
	}
	return trained.filter((session) => needed.has(session));
}

/** Shows which equipment an exercise was last done on. Unlike the rules, that counts warm-ups. */
function latestSessionOfEachExercise(history: readonly SessionWithSets[]) {
	const latest = new Map<string, SessionWithSets>();
	for (const session of history) {
		for (const { exercise } of session.sets) latest.set(exercise, session);
	}
	return latest.values();
}

/** Shows when each workout in the setup was last done. */
function latestSessionOfEachDay(history: readonly SessionWithSets[]) {
	return new Map(history.map((session) => [session.setupDay, session])).values();
}

/** The sessions with working sets of each exercise on each piece of equipment. */
function sessionsByLift(history: readonly SessionWithSets[]) {
	const byLift = new Map<string, SessionWithSets[]>();
	for (const session of history) {
		const lifts = new Set(session.sets.filter(({ isWarmup }) => !isWarmup).map(liftOf));
		for (const lift of lifts) {
			const sessions = byLift.get(lift) ?? [];
			sessions.push(session);
			byLift.set(lift, sessions);
		}
	}
	return [...byLift].map(([lift, sessions]) => ({ lift, sessions }));
}

const liftOf = ({ exercise, equipment }: WorkoutSet) => JSON.stringify([exercise, equipment]);

/** The sessions of one lift that its targets depend on, wherever it is in the workout. */
function neededForTargets({
	lift,
	sessions
}: {
	lift: string;
	sessions: readonly SessionWithSets[];
}): SessionWithSets[] {
	const [exercise, equipment]: string[] = JSON.parse(lift);
	const isAt = (position: number) => (set: WorkoutSet) =>
		!set.isWarmup && liftOf(set) === lift && set.position === position;
	const positions = new Set(
		sessions.flatMap(({ sets }) =>
			sets.filter((set) => !set.isWarmup && liftOf(set) === lift).map(({ position }) => position)
		)
	);

	const pastSessions = toPastSessions(sessions);
	const needed = sessions.slice(-SESSIONS_PER_LIFT);
	// No exercise is at 0, so that covers every place where this one hasn't been done yet.
	for (const position of [0, ...positions]) {
		const place = { exercise, equipment, position };
		// Each count ends at the session before it, so that one is needed too.
		const atSameWeight = countSessionsAtLatestWeight(resultsInAnyPlace(pastSessions, place));
		needed.push(...sessions.slice(-(atSameWeight + 1)));

		// One more than the count of declines is the first of them, and the one before ends the count.
		const comparable = sessions.filter(({ sets }) => sets.some(isAt(position)));
		needed.push(...comparable.slice(-(countDeclines(pastSessions, place) + 2)));
	}
	return needed;
}
