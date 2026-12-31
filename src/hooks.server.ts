import { building } from '$app/env';
import type { ServerInit } from '@sveltejs/kit/hooks';
import { getDb } from './lib/server/db/index.ts';
import { recordInstallation } from './lib/server/db/installation.ts';

// The server waits for this before it listens. If it throws, the app exits.
export const init: ServerInit = () => {
	if (building) return;
	recordInstallation(getDb());
};
