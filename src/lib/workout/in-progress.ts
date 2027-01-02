// Opening the workout in progress for the screen it was started for.

import { ActiveWorkout, type WorkoutData } from './active-workout.svelte.ts';
import { OnePageWorkout } from './one-page.svelte.ts';
import { sendWaitingSets } from './send.ts';
import type { WorkoutInProgress, WorkoutStorage } from './storage.ts';

export type WorkoutOnScreen = ActiveWorkout | OnePageWorkout;

export function openInProgress(
	storage: WorkoutStorage,
	workout: WorkoutInProgress,
	data: WorkoutData
): WorkoutOnScreen {
	// Only a workout for the one-page screen has its own list of exercises (docs/adr/T112).
	const Screen = workout.exercises === undefined ? ActiveWorkout : OnePageWorkout;
	return new Screen(storage, workout, data, () => sendWaitingSets(storage));
}

/** The offer to save a finished workout to the setup. Only the one-page screen makes one. */
export const offerIdOf = (workout: WorkoutOnScreen) =>
	workout instanceof OnePageWorkout ? workout.offerId : undefined;
