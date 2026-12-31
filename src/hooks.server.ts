import { building, dev } from '$app/env';
import type { ServerInit } from '@sveltejs/kit/hooks';
import { startNightlyBackups } from './lib/server/backup/nightly.ts';
import { getDb } from './lib/server/db/index.ts';
import { recordInstallation } from './lib/server/db/installation.ts';

// The server waits for this before it listens. If it throws, the app exits.
export const init: ServerInit = () => {
	if (building) return;
	const db = getDb();
	recordInstallation(db);
	// The dev server runs this again on each reload, which would start another nightly backup.
	if (!dev) startNightlyBackups(db.$client);
};
