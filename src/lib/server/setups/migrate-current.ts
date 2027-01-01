// Migrates people's setups after an upgrade. It's for when the app starts, not for requests: it's the
// one way a setup changes without its person making or approving the change. See the ADR on setup
// format changes.

import type { SetupError } from '../../setup/index.ts';
import type { Db } from '../db/index.ts';
import { setupRevisions } from '../db/schema.ts';
import { toCurrentFormat } from './current-format.ts';
import { latestRevision } from './index.ts';

/**
 * Migrates each person's current setup if it's in an older format, and saves it as a new revision.
 * A setup that can't be migrated is logged and left as it was, and the others still go ahead.
 */
export function migrateCurrentSetups(db: Db) {
	const people = db.selectDistinct({ userId: setupRevisions.userId }).from(setupRevisions).all();
	for (const { userId } of people) {
		try {
			migrateCurrentSetup(db, userId);
		} catch (error) {
			console.error(`Couldn't migrate the setup of user ${userId}. It was left as it was.`, error);
		}
	}
}

function migrateCurrentSetup(db: Db, userId: number) {
	db.transaction(
		() => {
			const { revision, setup } = latestRevision(db, userId)!;
			const result = toCurrentFormat(db, userId, setup);
			if (!result.ok) throw new Error(`Revision ${revision}: ${listErrors(result.errors)}`);
			if (result.setup === setup) return;

			db.insert(setupRevisions)
				.values({ userId, revision: revision + 1, setup: result.setup })
				.run();
		},
		{ behavior: 'immediate' }
	);
}

function listErrors(errors: SetupError[]): string {
	return errors.map(({ path, message }) => (path ? `${path}: ${message}` : message)).join('; ');
}
