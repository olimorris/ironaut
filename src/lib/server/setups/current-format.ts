import { currentFormat, migrateSetup, validateSetup } from '../../setup/index.ts';
import type { Setup, SetupValidation } from '../../setup/index.ts';
import type { Db } from '../db/index.ts';
import { userExerciseIds } from '../exercises/index.ts';

/**
 * A person's stored setup in the current format. One that's already in it was checked when it was
 * saved, so it's returned as it is. An older one is migrated and checked. Nothing is saved.
 *
 * `pendingExerciseIds` are for an imported proposal, whose exercises don't exist until it's approved.
 */
export function toCurrentFormat(
	db: Db,
	userId: number,
	stored: Setup,
	pendingExerciseIds: readonly string[] = []
): SetupValidation {
	if (stored.schema === currentFormat) return { ok: true, setup: stored };

	const migration = migrateSetup(stored);
	if (!migration.ok) return migration;
	const knownIds = new Set([...userExerciseIds(db, userId), ...pendingExerciseIds]);
	return validateSetup(migration.setup, knownIds);
}
