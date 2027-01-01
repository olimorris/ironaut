import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { productionEnv } from './production-env.ts';

/** Builds the copy of the app in this folder. If that fails, the error has everything known about why. */
export function runBuild(folder: string) {
	const vite = resolve('node_modules/vite/bin/vite.js');
	const built = spawnSync(process.execPath, [vite, 'build'], {
		cwd: folder,
		env: productionEnv(),
		encoding: 'utf8'
	});
	if (built.status === 0) return;

	// Every build prints a `tsconfig_invalid` warning to stderr, so stderr alone can hide the reason. A
	// build that's killed prints nothing about it.
	throw new Error(
		[
			'The build failed.',
			`Exit code: ${built.status ?? 'none'}`,
			`Signal: ${built.signal ?? 'none'}`,
			`Error from starting it: ${built.error ?? 'none'}`,
			`stdout:\n${built.stdout}`,
			`stderr:\n${built.stderr}`
		].join('\n')
	);
}
