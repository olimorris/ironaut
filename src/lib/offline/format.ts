/** What the server, the service worker and the pages agree on. */

/**
 * On every reply that goes through `src/hooks.server.ts`: the ID of the account it's for, or
 * `NOBODY`. A reply without it can have come from something in between, such as a proxy.
 */
export const ACCOUNT_HEADER = 'x-ironaut-account';
export const NOBODY = 'none';

/**
 * On a request that sends a session, a set or a change to one: the ID of the account that logged it.
 * If anyone else is signed in by then, the server stores nothing and answers 403.
 */
export const LOGGED_BY_HEADER = 'x-ironaut-logged-by';

/**
 * The format of what's downloaded for doing workouts offline. Raise it whenever `SavedData` changes, so
 * that a copy saved by another version is ignored instead of being read wrongly.
 */
export const SAVED_DATA_FORMAT = 1;
