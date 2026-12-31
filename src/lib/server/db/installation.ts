import type { Db } from './index.ts';
import { installation } from './schema.ts';

/** Saves when this installation first started. Later starts leave it as it is. */
export function recordInstallation(db: Db) {
	db.insert(installation).values({ id: 1, createdAt: new Date() }).onConflictDoNothing().run();
}
