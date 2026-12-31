// The only code that reads and writes the history tables. Every function takes the person's ID and
// touches only their history. Callers check what they pass in with `src/lib/history/`.

import { and, asc, between, eq, sql, type SQL } from 'drizzle-orm';
import type {
	HistoryFilter,
	SessionWithSets,
	WorkoutSession,
	WorkoutSet
} from '../../history/index.ts';
import type { Db } from '../db/index.ts';
import { workoutSessions, workoutSets } from '../db/schema.ts';

const sessionColumns = {
	id: workoutSessions.id,
	date: workoutSessions.date,
	startedAt: workoutSessions.startedAt,
	setupDay: workoutSessions.setupDay
};

const setColumns = {
	id: workoutSets.id,
	sessionId: workoutSets.sessionId,
	exercise: workoutSets.exercise,
	equipment: workoutSets.equipment,
	position: workoutSets.position,
	weightKg: workoutSets.weightKg,
	fullReps: workoutSets.fullReps,
	partialReps: workoutSets.partialReps,
	restPauseReps: workoutSets.restPauseReps,
	isWarmup: workoutSets.isWarmup,
	reachedFailure: workoutSets.reachedFailure,
	setupRevision: workoutSets.setupRevision,
	completedAt: workoutSets.completedAt
};

/**
 * Stores a session. If the person already has one with this ID, that one is kept and returned, even
 * if it differs.
 */
export function addSession(
	db: Db,
	userId: number,
	session: WorkoutSession
): { session: WorkoutSession; isNew: boolean } {
	const inserted = db
		.insert(workoutSessions)
		.values({ ...session, userId, startedAt: new Date(session.startedAt) })
		.onConflictDoNothing({ target: [workoutSessions.userId, workoutSessions.id] })
		.run();
	return { session: findSession(db, userId, session.id)!, isNew: inserted.changes > 0 };
}

/**
 * Stores a set. If the person already has one with this ID, that one is kept and returned, even if
 * it differs. Nothing is stored if the person doesn't have the set's session.
 */
export function addSet(
	db: Db,
	userId: number,
	set: WorkoutSet
): { set: WorkoutSet; isNew: boolean } | { missingSessionId: string } {
	return db.transaction(
		() => {
			const stored = findSet(db, userId, set.id);
			if (stored) return { set: stored, isNew: false };
			if (!findSession(db, userId, set.sessionId)) return { missingSessionId: set.sessionId };

			db.insert(workoutSets)
				.values({ ...set, userId, completedAt: new Date(set.completedAt) })
				.run();
			return { set: findSet(db, userId, set.id)!, isNew: true };
		},
		{ behavior: 'immediate' }
	);
}

/**
 * The person's sessions, oldest first, each with its sets in the order they were done. For an
 * exercise, it's each session that has it, with only that exercise's sets.
 */
export function readHistory(db: Db, userId: number, filter: HistoryFilter): SessionWithSets[] {
	const matchesFilter =
		'exercise' in filter
			? eq(workoutSets.exercise, filter.exercise)
			: between(workoutSessions.date, filter.from, filter.to);
	return sessionsWithSets(db, and(eq(workoutSessions.userId, userId), matchesFilter));
}

function sessionsWithSets(db: Db, condition: SQL | undefined): SessionWithSets[] {
	const rows = db
		.select({ session: sessionColumns, set: setColumns })
		.from(workoutSessions)
		// A session with no sets yet still has a row, with a null set.
		.leftJoin(
			workoutSets,
			and(
				eq(workoutSets.userId, workoutSessions.userId),
				eq(workoutSets.sessionId, workoutSessions.id)
			)
		)
		.where(condition)
		.orderBy(
			asc(workoutSessions.startedAt),
			asc(workoutSessions.id),
			asc(workoutSets.completedAt),
			// Sets completed in the same millisecond go in the order they arrived.
			sql`${workoutSets}.rowid`
		)
		.all();

	const sessions = new Map<string, SessionWithSets>();
	for (const { session, set } of rows) {
		const withSets = sessions.get(session.id) ?? { ...toSession(session), sets: [] };
		if (set) withSets.sets.push(toSet(set));
		sessions.set(session.id, withSets);
	}
	return [...sessions.values()];
}

function findSession(db: Db, userId: number, id: string): WorkoutSession | undefined {
	const row = db
		.select(sessionColumns)
		.from(workoutSessions)
		.where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.id, id)))
		.get();
	return row && toSession(row);
}

function findSet(db: Db, userId: number, id: string): WorkoutSet | undefined {
	const row = db
		.select(setColumns)
		.from(workoutSets)
		.where(and(eq(workoutSets.userId, userId), eq(workoutSets.id, id)))
		.get();
	return row && toSet(row);
}

const toSession = (row: Omit<WorkoutSession, 'startedAt'> & { startedAt: Date }) => ({
	...row,
	startedAt: row.startedAt.toISOString()
});

const toSet = (row: Omit<WorkoutSet, 'completedAt'> & { completedAt: Date }) => ({
	...row,
	completedAt: row.completedAt.toISOString()
});
