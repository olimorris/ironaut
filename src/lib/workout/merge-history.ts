import type { SessionWithSets } from '#lib/history/index.ts';

/**
 * The server's history with what's only on the device added, oldest first. A set in both counts
 * once, as the server has it, because it may have been corrected there.
 */
export function mergeHistory(
	fromServer: readonly SessionWithSets[],
	onDevice: readonly SessionWithSets[]
): SessionWithSets[] {
	const merged = new Map(fromServer.map((session) => [session.id, session]));
	for (const session of onDevice) {
		const received = merged.get(session.id);
		const receivedIds = new Set(received?.sets.map(({ id }) => id));
		const missingSets = session.sets.filter(({ id }) => !receivedIds.has(id));
		merged.set(session.id, {
			...(received ?? session),
			sets: [...(received?.sets ?? []), ...missingSets]
		});
	}
	return [...merged.values()].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}
