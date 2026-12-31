/** What the server, the service worker and the pages agree on. */

/**
 * On every reply that goes through `src/hooks.server.ts`: the ID of the account it's for, or
 * `NOBODY`. A reply without it can have come from something in between, such as a proxy.
 */
export const ACCOUNT_HEADER = 'x-ironaut-account';
export const NOBODY = 'none';

/**
 * The format of the data kept for drawing a workout offline. Raise it whenever `WorkoutData` changes,
 * so that a copy saved by another version is ignored instead of being shown wrongly.
 */
export const WORKOUT_DATA_FORMAT = 1;
