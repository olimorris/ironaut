/** The names that history's IDs and day keys stand for. */

import type { SessionWithSets } from '#lib/history/index.ts';
import type { Db } from '#lib/server/db/index.ts';
import type { Setup } from '#lib/setup/index.ts';
import { toCurrentFormat } from '#lib/server/setups/current-format.ts';
import {
	currentRevision,
	readRevision,
	userExerciseNames,
	type Revision
} from '#lib/server/setups/index.ts';

type Days = Setup['programme']['days'];

/** History can hold an ID that nothing else has (docs/adr/0016). */
export function exerciseNameReader(db: Db, userId: number) {
	const names = userExerciseNames(db, userId);
	return (exerciseId: string) => names.get(exerciseId) ?? 'Unknown exercise';
}

/**
 * Names a session's day from the setup revision it was trained under, or else from the current one.
 * If neither has the day, its key is all there is. A revision in a format that can't be migrated
 * counts as not having it (docs/adr/0015).
 */
export function dayNameReader(db: Db, userId: number) {
	const current = currentRevision(db, userId);
	const currentDays = daysOf(current);
	const daysByRevision = new Map([[current.revision, currentDays]]);

	function daysOf(revision: Revision | undefined): Days | undefined {
		if (!revision) return undefined;
		const migrated = toCurrentFormat(db, userId, revision.setup);
		// A stored setup that's already in the current format isn't checked again, so parts of it
		// can be missing whatever the types say.
		return migrated.ok ? migrated.setup.programme?.days : undefined;
	}

	/** Kept once read, because many workouts share a revision. */
	function daysInRevision(number: number): Days | undefined {
		if (!daysByRevision.has(number)) {
			daysByRevision.set(number, daysOf(readRevision(db, userId, number)));
		}
		return daysByRevision.get(number);
	}

	return ({ setupDay, sets }: SessionWithSets): string => {
		const trainedDays = sets.length > 0 ? daysInRevision(sets[0].setupRevision) : undefined;
		for (const days of [trainedDays, currentDays]) {
			// `hasOwn`, because the key comes from the device and could be "constructor".
			if (days && Object.hasOwn(days, setupDay) && days[setupDay]?.name) return days[setupDay].name;
		}
		return setupDay;
	};
}
