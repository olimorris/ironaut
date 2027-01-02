/** Keeps the device's copy of what a workout needs up to date, so that workouts can be done offline. */
import { validateSetup } from '#lib/setup/index.ts';
import { ownerInMemory, WorkoutStorage } from '#lib/workout/storage.ts';
import { isClearTime } from './cleared.ts';
import type { OfflineDownload } from './download.ts';

type Fetch = typeof globalThis.fetch;

/** A request that hangs would otherwise hold up every later refresh. */
const TIMEOUT_MS = 30_000;
/** How long to wait for another tab's refresh. A tab in the background can be paused during one. */
const WAIT_FOR_OTHER_TAB_MS = 60_000;

let running: Promise<void> | null = null;
let isAnotherWanted = false;

/**
 * Downloads everything again. If that fails, the copy from before stays as it was. It never throws.
 *
 * A call during another makes that one go round again, because something may have changed since it
 * asked. It resolves once they've all finished.
 */
export function refreshSavedData(fetch: Fetch = globalThis.fetch): Promise<void> {
	isAnotherWanted = true;
	running ??= refreshUntilNoneWanted(fetch).finally(() => (running = null));
	return running;
}

async function refreshUntilNoneWanted(fetch: Fetch) {
	while (isAnotherWanted) {
		isAnotherWanted = false;
		try {
			// One tab at a time, so that an older download can't replace a newer one.
			await navigator.locks.request(
				'ironaut-refresh',
				{ signal: AbortSignal.timeout(WAIT_FOR_OTHER_TAB_MS) },
				() => refreshOnce(fetch)
			);
		} catch (error) {
			console.warn("Couldn't refresh what's kept for working offline", error);
		}
	}
}

async function refreshOnce(fetch: Fetch) {
	// Both are read before asking. Someone else can sign in, and more sets can be sent, meanwhile.
	const ownerBefore = ownerInMemory();
	const confirmedBefore =
		ownerBefore.account === null
			? []
			: new WorkoutStorage(Number(ownerBefore.account)).readConfirmedChangeIds();

	const reply = await fetch('/api/v1/offline', { signal: AbortSignal.timeout(TIMEOUT_MS) });
	if (!reply.ok) throw new Error(`The server answered ${reply.status}`);
	const download: unknown = await reply.json();
	if (!isComplete(download)) throw new Error('The download has parts missing');

	const { accountId, currentSetup, exercises, equipment, weightUnit, history } = download;
	const { platesKg, workoutsClearedAt } = download;
	const { revision } = currentSetup;
	const exerciseIds = new Set(exercises.map(({ id }) => id));
	const validation = validateSetup(currentSetup.setup, exerciseIds);
	const isSameAccount = ownerBefore.account === String(accountId);
	await new WorkoutStorage(accountId).saveDownload(
		{
			savedData: {
				exercises,
				equipment,
				platesKg,
				weightUnit,
				history,
				changeIdsConfirmedBefore: isSameAccount ? confirmedBefore : [],
				brokenSetupRevision: validation.ok ? null : revision
			},
			workingSetup: validation.ok ? { revision, setup: validation.setup } : null,
			workoutsClearedAt
		},
		ownerBefore
	);
}

/** Something in between, such as a Wi-Fi sign-in page, can answer in place of the server. */
function isComplete(download: unknown): download is OfflineDownload {
	const { accountId, currentSetup, weightUnit, workoutsClearedAt, ...lists } = (download ??
		{}) as Partial<OfflineDownload>;
	const { exercises, equipment, platesKg, history } = lists;
	return (
		typeof accountId === 'number' &&
		typeof currentSetup?.revision === 'number' &&
		(weightUnit === 'kg' || weightUnit === 'lb') &&
		[exercises, equipment, platesKg, history].every(Array.isArray) &&
		(workoutsClearedAt == null || isClearTime(workoutsClearedAt))
	);
}
