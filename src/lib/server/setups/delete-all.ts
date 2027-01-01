import { eq } from 'drizzle-orm';
import { defaultSetup } from '../../setup/built-in/default.ts';
import type { Db } from '../db/index.ts';
import { setupProposals, setupRevisions } from '../db/schema.ts';
import { latestRevision } from './index.ts';

/**
 * Deletes every setup and proposal the person has, and stores the default setup in their place. Only
 * `src/lib/server/training-data/clear.ts` calls this, in its transaction.
 */
export function replaceAllSetupsWithDefault(db: Db, userId: number) {
	// Numbers carry on, because devices, open editors and agents take a higher one to be newer. Starting
	// at 1 again would let a deleted setup come back.
	const revision = (latestRevision(db, userId)?.revision ?? 0) + 1;
	db.delete(setupProposals).where(eq(setupProposals.userId, userId)).run();
	db.delete(setupRevisions).where(eq(setupRevisions.userId, userId)).run();
	db.insert(setupRevisions).values({ userId, revision, setup: defaultSetup }).run();
}
