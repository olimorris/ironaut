// Only code in `src/lib/server/history/` reads or writes the history tables. Every exported function
// here takes the person's ID and touches only their history. Callers check what they pass in, and
// `src/lib/history/` has the checks for the API and the history screens.

import { and, asc, between, desc, eq, sql, type SQL } from 'drizzle-orm';
import type {
	HistoryFilter,
	SessionWithSets,
	WorkoutSession,
	WorkoutSet
} from '../../history/index.ts';
import type { Db } from '../db/index.ts';
import { workoutSessions, workoutSets, workoutSetVersions } from '../db/schema.ts';
import type { SetEdit } from './set-edit.ts';

/** A set as it is now. */
export interface StoredSet {
	set: WorkoutSet;
	/** True if the person removed it, which leaves it out of history. */
	isRemoved: boolean;
}

/** One entry in a set's edit log. */
export interface SetVersion extends StoredSet {
	/**
	 * When the edit was made, or when it arrived if the device's clock was ahead. Null for the set as
	 * it was first sent.
	 */
	editedAt: string | null;
}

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

/** The same columns, from the edit log. */
const versionSetColumns = {
	id: workoutSetVersions.setId,
	sessionId: workoutSetVersions.sessionId,
	exercise: workoutSetVersions.exercise,
	equipment: workoutSetVersions.equipment,
	position: workoutSetVersions.position,
	weightKg: workoutSetVersions.weightKg,
	fullReps: workoutSetVersions.fullReps,
	partialReps: workoutSetVersions.partialReps,
	restPauseReps: workoutSetVersions.restPauseReps,
	isWarmup: workoutSetVersions.isWarmup,
	reachedFailure: workoutSetVersions.reachedFailure,
	setupRevision: workoutSetVersions.setupRevision,
	completedAt: workoutSetVersions.completedAt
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
 * it differs or has been removed. Nothing is stored if the person doesn't have the set's session.
 */
export function addSet(
	db: Db,
	userId: number,
	set: WorkoutSet
): (StoredSet & { isNew: boolean }) | { missingSessionId: string } {
	return db.transaction(
		() => {
			const stored = findSet(db, userId, set.id);
			if (stored) {
				// An edit can arrive before the first send, which then only belongs in the log.
				if (hasEditLog(db, userId, set.id)) logFirstSend(db, userId, set);
				return { ...stored, isNew: false };
			}
			if (!findSession(db, userId, set.sessionId)) return { missingSessionId: set.sessionId };

			insertSet(db, userId, set);
			return { ...findSet(db, userId, set.id)!, isNew: true };
		},
		{ behavior: 'immediate' }
	);
}

/**
 * Stores a session with all its sets, or nothing if any of it fails. If the person already has a
 * session with this ID, nothing is added, whatever the sets are.
 */
export function addWorkout(
	db: Db,
	userId: number,
	session: WorkoutSession,
	sets: readonly WorkoutSet[]
): { isNew: boolean } {
	return db.transaction(
		() => {
			const { isNew } = addSession(db, userId, session);
			if (!isNew) return { isNew };
			for (const set of sets) insertSet(db, userId, set);
			return { isNew };
		},
		{ behavior: 'immediate' }
	);
}

/**
 * Logs an edit, removal or putting back of a set, and returns the set as it is now. That isn't what
 * the edit says if a later one is already stored. `isNew` is false if the edit was sent before, and
 * then nothing changes. If the set itself hasn't arrived yet, the edit creates it. Nothing is stored
 * if the person doesn't have the session that the edit puts the set in.
 */
export function editSet(
	db: Db,
	userId: number,
	edit: SetEdit
): (StoredSet & { isNew: boolean }) | { missingSessionId: string } {
	const { set } = edit;
	return db.transaction(
		() => {
			if (hasEdit(db, userId, edit)) return { ...findSet(db, userId, set.id)!, isNew: false };
			if (!findSession(db, userId, set.sessionId)) return { missingSessionId: set.sessionId };

			const stored = findSet(db, userId, set.id);
			if (!stored) {
				insertSet(db, userId, set);
			} else if (!hasEditLog(db, userId, set.id)) {
				logFirstSend(db, userId, stored.set);
			}
			logEdit(db, userId, edit);
			useLatestVersion(db, userId, set.id);
			return { ...findSet(db, userId, set.id)!, isNew: true };
		},
		{ behavior: 'immediate' }
	);
}

/**
 * Every version of a set, with the one in use first and then from latest to earliest. Returns
 * undefined if the person has no such set.
 */
export function readSetVersions(db: Db, userId: number, setId: string): SetVersion[] | undefined {
	const stored = findSet(db, userId, setId);
	if (!stored) return undefined;
	const logged = loggedVersions(db, userId, setId);
	return logged.length > 0 ? logged : [{ ...stored, editedAt: null }];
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
		// A session with no sets still has a row, with a null set.
		.leftJoin(
			workoutSets,
			and(
				eq(workoutSets.userId, workoutSessions.userId),
				eq(workoutSets.sessionId, workoutSessions.id),
				eq(workoutSets.isRemoved, false)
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

/** Undefined if the person has no such session. */
export function findSession(db: Db, userId: number, id: string): WorkoutSession | undefined {
	const row = db
		.select(sessionColumns)
		.from(workoutSessions)
		.where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.id, id)))
		.get();
	return row && toSession(row);
}

/** Includes a set that was removed. */
export function findSet(db: Db, userId: number, id: string): StoredSet | undefined {
	const row = db
		.select({ set: setColumns, isRemoved: workoutSets.isRemoved })
		.from(workoutSets)
		.where(isSet(userId, id))
		.get();
	return row && { set: toSet(row.set), isRemoved: row.isRemoved };
}

function insertSet(db: Db, userId: number, set: WorkoutSet) {
	db.insert(workoutSets)
		.values({ ...set, userId, completedAt: new Date(set.completedAt) })
		.run();
}

const hasEditLog = (db: Db, userId: number, setId: string) =>
	loggedVersions(db, userId, setId).length > 0;

/** Whether this edit has been sent before. */
export function hasEdit(db: Db, userId: number, { id, set }: SetEdit): boolean {
	const found = db
		.select({ id: workoutSetVersions.id })
		.from(workoutSetVersions)
		.where(and(isVersionOf(userId, set.id), eq(workoutSetVersions.id, id)))
		.get();
	return found !== undefined;
}

/** Does nothing if the first send is already in the log. */
function logFirstSend(db: Db, userId: number, set: WorkoutSet) {
	db.insert(workoutSetVersions)
		.values({ ...toVersionRow(userId, set), id: set.id, isRemoved: false })
		.onConflictDoNothing()
		.run();
}

function logEdit(db: Db, userId: number, { id, editedAt, isRemoved, set }: SetEdit) {
	db.insert(workoutSetVersions)
		.values({
			...toVersionRow(userId, set),
			id,
			isRemoved,
			editedAt: new Date(editedAt),
			receivedAt: new Date()
		})
		.run();
}

/** Makes the stored set match the latest version in its log. */
function useLatestVersion(db: Db, userId: number, setId: string) {
	const [{ set, isRemoved }] = loggedVersions(db, userId, setId);
	db.update(workoutSets)
		.set({ ...set, completedAt: new Date(set.completedAt), isRemoved })
		.where(isSet(userId, setId))
		.run();
}

/** Latest first. This order decides which version of a set is in use. */
function loggedVersions(db: Db, userId: number, setId: string): SetVersion[] {
	// A device whose clock is ahead would otherwise win until everyone else's caught up.
	const countsFrom = sql<
		number | null
	>`min(${workoutSetVersions.editedAt}, ${workoutSetVersions.receivedAt})`;
	return db
		.select({ set: versionSetColumns, isRemoved: workoutSetVersions.isRemoved, countsFrom })
		.from(workoutSetVersions)
		.where(isVersionOf(userId, setId))
		.orderBy(
			// Null for the first send, which SQLite puts last, so any edit beats it.
			desc(countsFrom),
			// Two edits from a clock that's ahead can arrive in the same millisecond.
			desc(workoutSetVersions.editedAt),
			// Edits made at the same time need an order that doesn't depend on which arrived first.
			desc(workoutSetVersions.id)
		)
		.all()
		.map(({ set, isRemoved, countsFrom }) => ({
			set: toSet(set),
			isRemoved,
			editedAt: countsFrom === null ? null : new Date(countsFrom).toISOString()
		}));
}

const isSet = (userId: number, id: string) =>
	and(eq(workoutSets.userId, userId), eq(workoutSets.id, id));

const isVersionOf = (userId: number, setId: string) =>
	and(eq(workoutSetVersions.userId, userId), eq(workoutSetVersions.setId, setId));

function toVersionRow(userId: number, { id: setId, completedAt, ...values }: WorkoutSet) {
	return { ...values, userId, setId, completedAt: new Date(completedAt) };
}

const toSession = (row: Omit<WorkoutSession, 'startedAt'> & { startedAt: Date }) => ({
	...row,
	startedAt: row.startedAt.toISOString()
});

const toSet = (row: Omit<WorkoutSet, 'completedAt'> & { completedAt: Date }) => ({
	...row,
	completedAt: row.completedAt.toISOString()
});
