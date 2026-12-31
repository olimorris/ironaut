import type { ClientInit } from '@sveltejs/kit/hooks';
import { loadWorkouts } from '#lib/workout/storage.ts';

/** Storage that never answers mustn't stop the app from starting. */
const LONGEST_WAIT_MS = 3000;

// The first page is drawn after this. Pages read workouts without waiting, so they have to be in
// memory by then.
export const init: ClientInit = async () => {
	const tooLong = new Promise<void>((done) => setTimeout(done, LONGEST_WAIT_MS));
	await Promise.race([loadWorkouts(), tooLong]);
};
