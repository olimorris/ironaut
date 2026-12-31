import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { init } from './hooks.server.ts';
import { getDb } from './lib/server/db/index.ts';
import { installation } from './lib/server/db/schema.ts';

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'ironaut-'));
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(dir, { recursive: true });
});

// The server exits when `init` throws.
test('starting fails without DATABASE_PATH', () => {
	vi.stubEnv('DATABASE_PATH', undefined);

	expect(() => init()).toThrow('DATABASE_PATH is not set');
});

test('starting migrates the database at DATABASE_PATH and writes to it', () => {
	vi.stubEnv('DATABASE_PATH', join(dir, 'test.db'));

	init();

	const db = getDb();
	const rows = db.select().from(installation).all();
	db.$client.close();
	expect(rows).toEqual([{ id: 1, createdAt: expect.any(Date) }]);
});
