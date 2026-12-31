import type { WorkoutData } from '#lib/workout/active-workout.svelte.ts';

/** What `/api/v1/offline` sends. */
export interface OfflineDownload extends Omit<WorkoutData, 'changeIdsConfirmedBefore'> {
	/** Whose it all is. */
	accountId: number;
	/** The latest revision, which might be broken. */
	currentSetup: { revision: number; setup: unknown };
}
