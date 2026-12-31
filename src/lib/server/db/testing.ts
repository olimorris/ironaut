import { onTestFinished } from 'vitest';
import { openDatabase, type Db } from './index.ts';

/**
 * A new, empty database with every migration applied, for one test. Call it in the test or in
 * `beforeEach`. It's in memory, and closes when the test ends.
 */
export function createTestDb(): Db {
	const db = openDatabase(':memory:');
	onTestFinished(() => {
		db.$client.close();
	});
	return db;
}
