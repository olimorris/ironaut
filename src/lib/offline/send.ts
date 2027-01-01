/**
 * Sends what's waiting on this device while the app is open. See the ADR on sending waiting sets in
 * docs/adr.
 */
import { readWorkoutSet, type WorkoutSession } from '#lib/history/index.ts';
import {
	hasWaitingSets,
	workoutsSaved,
	WorkoutStorage,
	type StoredReply
} from '#lib/workout/storage.ts';
import { askWho } from './ask-who.ts';
import { isClearTime } from './cleared.ts';
import { connection, sending } from './connection.svelte.ts';
import { ACCOUNT_HEADER, LOGGED_BY_HEADER, NOBODY } from './format.ts';
import { readUnsentSets, type UnsentSet } from './queue.ts';

type Fetch = typeof globalThis.fetch;

/** A request that hangs would otherwise hold up everything behind it. */
const TIMEOUT_MS = 20_000;
/** How long to wait for another tab to finish sending. A tab in the background can be paused. */
const WAIT_FOR_OTHER_TAB_MS = 60_000;

/**
 * What came of one request:
 * - `stored`: it's on the server
 * - `refused`: Ironaut said that it won't take it
 * - `cleared`: it's from before the person deleted their workouts, so it has to go from here too
 * - `no session`: the set's session has to be sent first
 * - `failed`: Ironaut answered, but had an error. It may take the next one
 * - `no answer`: nothing came back from Ironaut itself. It may have stored it
 * - `not theirs`: another account is signed in now, or nobody
 */
type Outcome =
	| { kind: 'stored'; reply: Response }
	| { kind: 'refused'; reason: string }
	| { kind: 'cleared'; workoutsClearedAt: string }
	| { kind: 'no session' | 'failed' | 'no answer' | 'not theirs' };

let running: Promise<void> | null = null;
let isAnotherWanted = false;

/**
 * Sends everything that the person signed in has waiting. What fails stays on the device for the next
 * call, and what's refused stays until they decide what to do, unless it's from before they deleted
 * their workouts. Call it at any time. It never throws.
 *
 * A call during another makes that one go round again. It resolves once they've all finished.
 */
export function sendWaiting(fetch: Fetch = globalThis.fetch): Promise<void> {
	isAnotherWanted = true;
	running ??= sendUntilNoneWanted(fetch).finally(() => (running = null));
	return running;
}

async function sendUntilNoneWanted(fetch: Fetch) {
	while (isAnotherWanted) {
		isAnotherWanted = false;
		try {
			await sendOnce(fetch);
		} catch (error) {
			sending.timesLeftWaiting++;
			console.warn('Some sets are still waiting to be sent', error);
		}
	}
}

async function sendOnce(fetch: Fetch) {
	if (!hasWaitingSets()) return;
	const [account] = await Promise.all([askWhoIsSignedIn(fetch), workoutsSaved()]);
	if (account === undefined) {
		connection.isOffline = true;
		return;
	}
	sending.signedInAccount = account;
	if (account === null) return;

	// One tab at a time, so that nothing is sent twice at once, or before what it depends on.
	const { isAnySent, isAnyLeft } = await navigator.locks.request(
		'ironaut-send',
		{ signal: AbortSignal.timeout(WAIT_FOR_OTHER_TAB_MS) },
		async () => {
			const result = await sendAll(account, fetch);
			// The next tab reads the queue, so what was sent has to be out of it.
			await workoutsSaved();
			return result;
		}
	);
	if (isAnySent) sending.timesSent++;
	if (isAnyLeft) sending.timesLeftWaiting++;
}

/** Null if nobody is signed in, and undefined if Ironaut can't be reached. */
async function askWhoIsSignedIn(fetch: Fetch): Promise<string | null | undefined> {
	try {
		const reply = await fetch('/workout/account', {
			// Signed out, it redirects to the sign-in page.
			redirect: 'manual',
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		if (reply.type === 'opaqueredirect') {
			// A Wi-Fi sign-in page redirects too, and the browser hides where to.
			const account = await askWho();
			return account === NOBODY ? null : account;
		}
		if (!reply.ok || !reply.headers.has(ACCOUNT_HEADER)) return undefined;
		return String((await reply.json()).accountId);
	} catch {
		return undefined;
	}
}

async function sendAll(account: string, fetch: Fetch) {
	const storage = new WorkoutStorage(Number(account));
	const waiting = (await readUnsentSets())
		.filter((unsent) => unsent.account === account && !unsent.refusal)
		.sort(
			(a, b) =>
				a.session.startedAt.localeCompare(b.session.startedAt) ||
				a.set.completedAt.localeCompare(b.set.completedAt)
		);
	const post = (path: string, body: unknown) => postAs(account, path, body, fetch);

	const sessionOutcomes = new Map<string, Outcome['kind']>();
	for (const { session, isConfirmed } of storage.readSessions()) {
		if (isConfirmed) sessionOutcomes.set(session.id, 'stored');
	}
	async function sendSession(session: WorkoutSession): Promise<Outcome> {
		const outcome = await post('/api/v1/sessions', session);
		sessionOutcomes.set(session.id, outcome.kind);
		if (outcome.kind === 'stored') storage.saveSession(session, { isConfirmed: true });
		if (outcome.kind === 'refused') {
			const itsSets = waiting.filter((unsent) => unsent.session.id === session.id);
			for (const unsent of itsSets) storage.refuseSent(unsent, outcome.reason);
		}
		if (outcome.kind === 'cleared') {
			storage.dropClearedSession(session.id, outcome.workoutsClearedAt);
		}
		return outcome;
	}

	let isAnySent = false;
	let isAnyLeft = false;
	for (const { id, session } of waiting) {
		if (!sessionOutcomes.has(session.id)) {
			const { kind } = await sendSession(session);
			if (kind === 'not theirs') return { isAnySent, isAnyLeft };
			if (kind === 'no answer') return { isAnySent, isAnyLeft: true };
			if (kind === 'failed') isAnyLeft = true;
		}
		if (sessionOutcomes.get(session.id) !== 'stored') continue;

		// It can have been changed or removed since the queue was read.
		const unsent = await storage.startSending(id);
		if (!unsent) continue;
		const { path, body } = requestFor(unsent);
		let outcome = await post(path, body);
		// The server no longer has the session, such as after a backup was restored.
		if (outcome.kind === 'no session') {
			outcome = await sendSession(session);
			if (outcome.kind === 'refused' || outcome.kind === 'cleared') continue;
			if (outcome.kind === 'stored') outcome = await post(path, body);
		}

		if (outcome.kind === 'stored') {
			storage.confirmSent(unsent, await readStoredReply(outcome.reply, unsent));
			isAnySent = true;
		} else if (outcome.kind === 'refused') {
			storage.refuseSent(unsent, outcome.reason);
		} else if (outcome.kind === 'cleared') {
			storage.dropClearedSet(unsent, outcome.workoutsClearedAt);
		} else if (outcome.kind === 'not theirs') {
			return { isAnySent, isAnyLeft };
		} else if (outcome.kind === 'no answer') {
			return { isAnySent, isAnyLeft: true };
		} else {
			// It may be only this set that the server fails on.
			isAnyLeft = true;
		}
	}
	return { isAnySent, isAnyLeft };
}

/** An edit or a removal has the whole set, so it doesn't matter whether the set itself has arrived. */
function requestFor({ set, edit, removal }: UnsentSet): { path: string; body: unknown } {
	const change = removal ?? edit;
	if (!change) return { path: '/api/v1/sets', body: set };
	const { id, editedAt } = change;
	const body = { id, editedAt, isRemoved: removal !== undefined, set };
	return { path: '/api/v1/sets/edits', body };
}

/** Names the account in the request, because someone else can sign in just before it arrives. */
async function postAs(
	account: string,
	path: string,
	body: unknown,
	fetch: Fetch
): Promise<Outcome> {
	let reply: Response;
	try {
		reply = await fetch(path, {
			method: 'POST',
			headers: { 'content-type': 'application/json', [LOGGED_BY_HEADER]: account },
			body: JSON.stringify(body),
			redirect: 'manual',
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch {
		return { kind: 'no answer' };
	}
	// Without it, the answer is from something in between, such as a proxy.
	if (!reply.headers.has(ACCOUNT_HEADER)) return { kind: 'no answer' };
	if (reply.ok) return { kind: 'stored', reply };
	switch (reply.status) {
		case 400: {
			const { message: reason, workoutsClearedAt } = (await reply.json().catch(() => null)) ?? {};
			if (isClearTime(workoutsClearedAt)) return { kind: 'cleared', workoutsClearedAt };
			return typeof reason === 'string' ? { kind: 'refused', reason } : { kind: 'failed' };
		}
		case 401:
		case 403:
			return { kind: 'not theirs' };
		case 409:
			return { kind: 'no session' };
		default:
			return { kind: 'failed' };
	}
}

/** What the server has now. That isn't what was sent if a later change was already there. */
async function readStoredReply(reply: Response, sent: UnsentSet): Promise<StoredReply> {
	const isChange = sent.edit !== undefined || sent.removal !== undefined;
	const { isRemoved = false, ...rest } = (await reply.json().catch(() => null)) ?? {};
	const checked = readWorkoutSet(isChange ? rest.set : rest);
	const sentAt = Date.parse(reply.headers.get('date') ?? '');
	const confirmedAt = Number.isNaN(sentAt) ? undefined : new Date(sentAt).toISOString();
	// The status already says that it's stored.
	if ('problem' in checked) return { set: sent.set, isRemoved: Boolean(sent.removal), confirmedAt };
	return { set: checked.value, isRemoved, confirmedAt };
}
