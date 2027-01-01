import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inject, vi } from 'vitest';
import { Connection } from './connection.ts';
import { productionEnv } from './production-env.ts';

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
export async function startServer(settings: NodeJS.ProcessEnv = {}): Promise<Server> {
	const dataFolder = mkdtempSync(join(tmpdir(), 'ironaut-e2e-data-'));
	const port = await findFreePort();
	const connection = await Connection.open();
	connection.forwardTo(port);
	const { origin } = connection;
	const databasePath = join(dataFolder, 'ironaut.db');
	const app = spawn(process.execPath, ['build'], {
		cwd: inject('builtAppFolder'),
		env: {
			...productionEnv(),
			PORT: String(port),
			ORIGIN: origin,
			DATABASE_PATH: databasePath,
			BACKUPS_PATH: dataFolder,
			...settings
		}
	});
	let log = '';
	app.stdout.on('data', (data) => (log += data));
	app.stderr.on('data', (data) => (log += data));

	const stop = async () => {
		connection.close();
		if (app.exitCode === null && app.signalCode === null) {
			const exited = once(app, 'exit');
			app.kill('SIGKILL');
			await exited;
		}
		rmSync(dataFolder, { recursive: true, force: true });
	};

	try {
		const setupCode = await vi.waitFor(
			() => {
				const code = /^ {4}([0-9A-Z-]+)$/m.exec(log)?.[1];
				if (!code || !log.includes('Listening on')) {
					throw new Error(`The app hasn't started. Its log: ${log}`);
				}
				return code;
			},
			{ timeout: 30_000 }
		);
		return { origin, setupCode, connection, databasePath, stop };
	} catch (error) {
		await stop();
		throw error;
	}
}

async function findFreePort() {
	const probe = createServer().listen(0);
	await once(probe, 'listening');
	const { port } = probe.address() as AddressInfo;
	probe.close();
	await once(probe, 'close');
	return port;
}
