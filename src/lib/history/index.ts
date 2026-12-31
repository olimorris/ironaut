// People's workout history. It runs in the browser and on the server, so it imports nothing from
// Node, Svelte or the database.

export { readHistoryFilter, readWorkoutSession, readWorkoutSet, type HistoryFilter } from './input';
export { toPastSessions } from './past-sessions';

/** One workout, as the API sends and receives it. */
export interface WorkoutSession {
	/** A UUID made on the device. */
	id: string;
	/** The calendar date where the person was, as YYYY-MM-DD. */
	date: string;
	/** In the form that `Date.toISOString()` gives. */
	startedAt: string;
	/** The day's key in the setup, such as `push`. */
	setupDay: string;
}

/** One set, as the API sends and receives it. */
export interface WorkoutSet {
	/** A UUID made on the device. */
	id: string;
	sessionId: string;
	/** An exercise ID. The exercise may no longer exist. */
	exercise: string;
	/** The ID of a piece of equipment, which may no longer exist. */
	equipment: string;
	/** The exercise's place in the workout, from 1. All sets of one exercise there share it. */
	position: number;
	/** 0 for a bodyweight exercise with no added weight. */
	weightKg: number;
	fullReps: number;
	partialReps: number;
	restPauseReps: number;
	isWarmup: boolean;
	reachedFailure: boolean;
	/** The setup revision the person was following. */
	setupRevision: number;
	/** In the form that `Date.toISOString()` gives. */
	completedAt: string;
}

export interface SessionWithSets extends WorkoutSession {
	/** In the order they were done. */
	sets: WorkoutSet[];
}
