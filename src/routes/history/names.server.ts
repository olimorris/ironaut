/** The names that history's IDs and day keys stand for. */

import type { SessionWithSets } from '#lib/history/index.ts';
import type { Db } from '#lib/server/db/index.ts';
import { currentRevision, readRevision, userExerciseNames } from '#lib/server/setups/index.ts';

/** History can hold an ID that nothing else has (docs/adr/0016). */
export function exerciseNameReader(db: Db, userId: number) {
	const names = userExerciseNames(db, userId);
	return (exerciseId: string) => names.get(exerciseId) ?? 'Unknown exercise';
}

/**
 * Names a session's day from the setup revision it was trained under, or else from the current one.
 * If neither has the day, its key is all there is.
 */
export function dayNameReader(db: Db, userId: number) {
	const current = currentRevision(db, userId);
	const revisions = new Map([[current.revision, current]]);

	function revisionNumbered(number: number) {
		const revision = revisions.get(number) ?? readRevision(db, userId, number);
		if (revision) revisions.set(number, revision);
		return revision;
	}

	return ({ setupDay, sets }: SessionWithSets): string => {
		const trained = sets.length > 0 ? revisionNumbered(sets[0].setupRevision) : undefined;
		for (const revision of [trained, current]) {
			const days = revision?.setup.programme.days;
			// `hasOwn`, because the key comes from the device and could be "constructor".
			if (days && Object.hasOwn(days, setupDay)) return days[setupDay].name;
		}
		return setupDay;
	};
}
