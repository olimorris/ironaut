import type { Setup } from '../schema';
import { changedCopy } from './copy';

export type WorkoutStyle = NonNullable<Setup['screens']['workoutStyle']>;

/** Which screen workouts are done on. A setup that doesn't say uses `one-page`. */
export function setWorkoutStyle(setup: Setup, workoutStyle: WorkoutStyle): Setup {
	return changedCopy(setup, ({ screens }) => {
		screens.workoutStyle = workoutStyle;
	});
}
