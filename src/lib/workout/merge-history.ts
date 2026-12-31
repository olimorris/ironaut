import type { SessionWithSets } from '#lib/history/index.ts';
import { changeIdOf } from '#lib/offline/queue.ts';
import { isUndone, type DeviceSession, type DeviceSet, type UndoneSet } from './storage.ts';

export interface MergedSession extends SessionWithSets {
	/** Those with something still to send, removals included. */
	waitingSetIds: ReadonlySet<string>;
	refusedSetIds: ReadonlySet<string>;
}

/**
 * Whether the server's history was read after it confirmed this, so it says how things are now.
 * Undefined if that isn't known.
 */
export type IsInServersHistory = (confirmed: DeviceSet | UndoneSet) => boolean | undefined;

/** For history that was downloaded. `changeIds` is undefined for a page's own data. See `WorkoutData`. */
export const confirmedBeforeDownload =
	(changeIds: readonly string[] | undefined): IsInServersHistory =>
	(confirmed) =>
		changeIds?.includes(changeIdOf(confirmed));

/**
 * The server's history with what's on the device added, oldest first. A set in both counts once. It's
 * as the server has it, because it may have been corrected there, unless this device has a newer edit.
 * A set removed on the device is left out, because the server may not have been told yet.
 */
export function mergeHistory(
	fromServer: readonly SessionWithSets[],
	onDevice: readonly DeviceSession[],
	isInServersHistory: IsInServersHistory
): MergedSession[] {
	const merged = new Map(fromServer.map((session) => [session.id, notWaiting(session)]));
	for (const { session, sets, undoneSets } of onDevice) {
		const received = merged.get(session.id) ?? notWaiting({ ...session, sets: [] });
		merged.set(session.id, mergeSession(received, [...sets, ...undoneSets], isInServersHistory));
	}
	return [...merged.values()].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

const notWaiting = (session: SessionWithSets): MergedSession => ({
	...session,
	waitingSetIds: new Set(),
	refusedSetIds: new Set()
});

function mergeSession(
	received: MergedSession,
	onDevice: readonly (DeviceSet | UndoneSet)[],
	isInServersHistory: IsInServersHistory
): MergedSession {
	const sets = new Map(received.sets.map((set) => [set.id, set]));
	const waitingSetIds = new Set<string>();
	const refusedSetIds = new Set<string>();
	for (const entry of onDevice) {
		const { set, isConfirmed, refusal } = entry;
		const isRead = isConfirmed ? isInServersHistory(entry) : false;
		if (isRead) continue;

		if (!isConfirmed) (refusal ? refusedSetIds : waitingSetIds).add(set.id);
		if (isUndone(entry)) {
			sets.delete(set.id);
			continue;
		}
		const isNewerHere = entry.edit !== undefined && isRead === false;
		if (isNewerHere || !sets.has(set.id)) sets.set(set.id, set);
	}
	const inOrder = [...sets.values()].sort((a, b) => a.completedAt.localeCompare(b.completedAt));
	return { ...received, sets: inOrder, waitingSetIds, refusedSetIds };
}
