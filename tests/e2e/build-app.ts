import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { TestProject } from 'vitest/node';
import { productionEnv } from './production-env.ts';

declare module 'vitest' {
	interface ProvidedContext {
		/** The folder that holds the built app. */
		builtAppFolder: string;
	}
}

/** Builds the app once for all the browser tests. It builds a copy, so the repo's `build/` is left alone. */
export default function buildApp(project: TestProject) {
	const folder = mkdtempSync(join(tmpdir(), 'ironaut-e2e-'));
	const removeFolder = () => rmSync(folder, { recursive: true, force: true });

	for (const name of [
		'src',
		'static',
		'drizzle',
		'package.json',
		'tsconfig.json',
		'vite.config.ts'
	]) {
		cpSync(name, join(folder, name), { recursive: true });
	}
	symlinkSync(resolve('node_modules'), join(folder, 'node_modules'));

	const vite = resolve('node_modules/vite/bin/vite.js');
	const built = spawnSync(process.execPath, [vite, 'build'], { cwd: folder, env: productionEnv() });
	if (built.status !== 0) {
		removeFolder();
		throw new Error(`The build failed: ${built.stderr}`);
	}

	project.provide('builtAppFolder', folder);
	return removeFolder;
}
