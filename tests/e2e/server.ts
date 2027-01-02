import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inject } from 'vitest';
import { Connection } from './connection.ts';
import { runApp, startOnFreePort } from './run-app.ts';

export interface Server {
	origin: string;
	/** What the server's log gives for creating the first account. */
	setupCode: string;
	/** What people reach it through. */
	connection: Connection;
	databasePath: string;
	stop(): Promise<void>;
}

/** Runs the built app as a new install, with a database that no other server uses. */
export function startServer(settings: NodeJS.ProcessEnv = {}): Promise<Server> {
	return startOnFreePort((port) => startServerOn(port, settings));
}

async function startServerOn(port: number, settings: NodeJS.ProcessEnv): Promise<Server> {
	const dataFolder = mkdtempSync(join(tmpdir(), 'ironaut-e2e-data-'));
	const connection = await Connection.open();
	connection.forwardTo(port);
	const { origin } = connection;
	const databasePath = join(dataFolder, 'ironaut.db');
	const removeDataFolder = () => rmSync(dataFolder, { recursive: true, force: true });

	try {
		const { started: setupCode, stop } = await runApp(
			inject('builtAppFolder'),
			{
				PORT: String(port),
				ORIGIN: origin,
				DATABASE_PATH: databasePath,
				BACKUPS_PATH: dataFolder,
				...settings
			},
			(log) => (log.includes('Listening on') ? /^ {4}([0-9A-Z-]+)$/m.exec(log)?.[1] : undefined),
			30_000
		);
		return {
			origin,
			setupCode,
			connection,
			databasePath,
			async stop() {
				connection.close();
				await stop();
				removeDataFolder();
			}
		};
	} catch (error) {
		connection.close();
		removeDataFolder();
		throw error;
	}
}
