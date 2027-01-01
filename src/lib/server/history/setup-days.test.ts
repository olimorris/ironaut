import { expect, test } from 'vitest';
import { addAccount } from '../auth/testing.ts';
import { createTestDb } from '../db/testing.ts';
import { addSession } from './index.ts';
import { usedWorkoutKeys } from './setup-days.ts';

test("lists each of the person's workout keys once, and nobody else's", async () => {
	const db = createTestDb();
	const ann = (await addAccount(db, 'Ann')).id;
	const bob = (await addAccount(db, 'Bob')).id;
	const train = (userId: number, setupDay: string) =>
		addSession(db, userId, {
			id: crypto.randomUUID(),
			date: '2026-12-31',
			startedAt: '2026-12-31T18:30:00.000Z',
			setupDay
		});
	train(ann, 'push');
	train(ann, 'push');
	train(ann, 'removed');
	train(bob, 'legs');

	expect(usedWorkoutKeys(db, ann)).toEqual(new Set(['push', 'removed']));
});
