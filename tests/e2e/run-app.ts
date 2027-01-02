import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { vi } from 'vitest';
import { productionEnv } from './production-env.ts';

const MAX_START_ATTEMPTS = 3;

class PortTakenError extends Error {}

/** Calls `start` with a free port, and again with another if the app finds that one taken. */
export async function startOnFreePort<T>(start: (port: number) => Promise<T>): Promise<T> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await start(await findFreePort());
		} catch (error) {
			// The port is only free when it's picked, so something else can take it before the app does.
			if (!(error instanceof PortTakenError) || attempt === MAX_START_ATTEMPTS) throw error;
		}
	}
}

/**
 * Runs the app built in `folder`, and waits until `readStarted` finds in its log that it has started.
 * If it doesn't start, it's stopped, and the error has its log.
 */
export async function runApp<T>(
	folder: string,
	settings: NodeJS.ProcessEnv,
	readStarted: (log: string) => T | undefined,
	timeout: number
) {
	const app = spawn(process.execPath, ['build'], {
		cwd: folder,
		env: { ...productionEnv(), ...settings }
	});
	let log = '';
	app.stdout.on('data', (data) => (log += data));
	app.stderr.on('data', (data) => (log += data));
	// `close` comes after the last of the log, unlike `exit`.
	let hasClosed = false;
	app.on('close', () => (hasClosed = true));

	const stop = async () => {
		if (app.exitCode === null && app.signalCode === null) {
			const exited = once(app, 'exit');
			app.kill('SIGKILL');
			await exited;
		}
	};

	try {
		const started = await vi.waitFor(
			() => {
				const found = readStarted(log);
				if (found !== undefined) return found;
				// An app that has stopped won't start, so there's nothing left to wait for.
				if (hasClosed) return undefined;
				throw new Error(`The app hasn't started. Its log: ${log}`);
			},
			{ timeout }
		);
		if (started === undefined) {
			const StartError = log.includes('listen EADDRINUSE') ? PortTakenError : Error;
			throw new StartError(`The app stopped before it started. Its log: ${log}`);
		}
		return { started, stop };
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
