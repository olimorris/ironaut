import { sendWaiting } from '#lib/offline/send.ts';
import type { WorkoutStorage } from './storage.ts';

/**
 * Sends what's waiting, for the workout screen. Only the account that's signed in has its changes sent,
 * and that isn't always the one whose workout is open. It never throws.
 */
export const sendWaitingSets = (_openWorkout: WorkoutStorage, fetch?: typeof globalThis.fetch) =>
	sendWaiting(fetch);
