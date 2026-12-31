import {
	isUndone,
	type DeviceSession,
	type DeviceSet,
	type UndoneSet,
	type WorkoutStorage
} from './storage.ts';

type Fetch = typeof globalThis.fetch;

/** A request that hangs would otherwise hold up every later set. */
const TIMEOUT_MS = 20_000;

/** Whether another round was asked for, by the account that's being sent for now. */
const isAnotherRoundWanted = new Map<number, boolean>();

/**
 * Sends everything the server hasn't confirmed, each session before its sets. What fails or is
 * refused stays on the device, marked as not sent, for the next call. It never throws.
 *
 * A call during another only asks that one to go round again, so nothing is sent twice at once.
 */
export async function sendWaitingSets(storage: WorkoutStorage, fetch: Fetch = globalThis.fetch) {
	const { accountId } = storage;
	if (isAnotherRoundWanted.has(accountId)) {
		isAnotherRoundWanted.set(accountId, true);
		return;
	}
	do {
		isAnotherRoundWanted.set(accountId, false);
		try {
			for (const session of storage.readSessions()) await sendSession(storage, session, fetch);
		} catch (error) {
			// No connection, or someone else is signed in, so the rest would fail too.
			console.warn('Some sets are still waiting to be sent', error);
		}
	} while (isAnotherRoundWanted.get(accountId));
	isAnotherRoundWanted.delete(accountId);
}

async function sendSession(
	storage: WorkoutStorage,
	{ session, isConfirmed, sets, undoneSets }: DeviceSession,
	fetch: Fetch
) {
	const waiting = [...sets, ...undoneSets].filter((entry) => !entry.isConfirmed);
	if (waiting.length === 0) return;

	const post = (path: string, body: unknown) => postAs(storage.accountId, path, body, fetch);
	const postSession = async () => {
		const { ok } = await post('/api/v1/sessions', session);
		if (ok) storage.saveSession(session, { isConfirmed: true });
		return ok;
	};

	if (!isConfirmed && !(await postSession())) return;
	for (const entry of waiting) {
		const { path, body } = requestFor(entry);
		let response = await post(path, body);
		// The server no longer has the session, such as after a backup was restored.
		if (response.status === 409 && (await postSession())) {
			response = await post(path, body);
		}
		if (response.ok) storage.confirmSent(entry);
	}
}

/** The server takes a removal whether or not the set has arrived, and in either order. */
function requestFor(entry: DeviceSet | UndoneSet): { path: string; body: unknown } {
	if (!isUndone(entry)) return { path: '/api/v1/sets', body: entry.set };
	const body = { ...entry.removal, isRemoved: true, set: entry.set };
	return { path: '/api/v1/sets/edits', body };
}

/**
 * The API stores a set for whoever is signed in, and that may have changed in another tab. So this
 * checks before every send, or one person's set could be stored as another's.
 */
async function postAs(accountId: number, path: string, body: unknown, fetch: Fetch) {
	const signedIn = await fetch('/workout/account', {
		// Signed out, it redirects to the sign-in page.
		redirect: 'manual',
		signal: AbortSignal.timeout(TIMEOUT_MS)
	});
	if (!signedIn.ok) throw new Error(`Couldn't check who's signed in (${signedIn.status})`);
	if ((await signedIn.json()).accountId !== accountId) throw new Error('Someone else is signed in');

	return fetch(path, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(TIMEOUT_MS)
	});
}
