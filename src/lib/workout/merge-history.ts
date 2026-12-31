import type { SessionWithSets } from '#lib/history/index.ts';

export interface SessionOnDevice extends SessionWithSets {
	undoneSetIds: readonly string[];
}

/**
 * The server's history with what's only on the device added, oldest first. A set in both counts
 * once, as the server has it, because it may have been corrected there. A set undone on the device
 * is left out, because the server may not have been told yet.
 *
 * @param setIdsConfirmedBefore see `WorkoutData`
 */
export function mergeHistory(
	fromServer: readonly SessionWithSets[],
	onDevice: readonly SessionOnDevice[],
	setIdsConfirmedBefore: readonly string[] = []
): SessionWithSets[] {
	const merged = new Map(fromServer.map((session) => [session.id, session]));
	for (const { undoneSetIds, ...session } of onDevice) {
		const received = merged.get(session.id);
		const receivedSets = received?.sets ?? [];
		const knownIds = new Set([...receivedSets.map(({ id }) => id), ...setIdsConfirmedBefore]);
		const keptSets = receivedSets.filter(({ id }) => !undoneSetIds.includes(id));
		const missingSets = session.sets.filter(({ id }) => !knownIds.has(id));
		merged.set(session.id, { ...(received ?? session), sets: [...keptSets, ...missingSets] });
	}
	return [...merged.values()].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}
