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

const MAX_START_ATTEMPTS = 3;

class PortTakenError extends Error {}

/** Runs the built app as a new install, with a database that no other server uses. */
export async function startServer(settings: NodeJS.ProcessEnv = {}): Promise<Server> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await startServerOnce(settings);
		} catch (error) {
			// The port is only free when it's picked, so something else can take it before the app does.
			if (!(error instanceof PortTakenError) || attempt === MAX_START_ATTEMPTS) throw error;
		}
	}
}

async function startServerOnce(settings: NodeJS.ProcessEnv): Promise<Server> {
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
	// `close` comes after the last of the log, unlike `exit`.
	let hasClosed = false;
	app.on('close', () => (hasClosed = true));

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
				if (code && log.includes('Listening on')) return code;
				// An app that has stopped won't start, so there's nothing left to wait for.
				if (hasClosed) return undefined;
				throw new Error(`The app hasn't started. Its log: ${log}`);
			},
			{ timeout: 30_000 }
		);
		if (!setupCode) {
			const StartError = log.includes('listen EADDRINUSE') ? PortTakenError : Error;
			throw new StartError(`The app stopped before it started. Its log: ${log}`);
		}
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
