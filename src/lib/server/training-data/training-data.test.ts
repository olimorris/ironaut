import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { WorkoutSet } from '#lib/history/index.ts';
import { DEFAULT_BAR_KG, DEFAULT_PLATES_KG } from '#lib/equipment/index.ts';
import { defaultSetup } from '#lib/setup/index.ts';
import { startSession } from '../auth/sessions.ts';
import { Device, everyRow } from '../auth/testing.ts';
import type { Db } from '../db/index.ts';
import { equipment, setupRevisions, users } from '../db/schema.ts';
import { createTestDb } from '../db/testing.ts';
import { listEquipment } from '../equipment/index.ts';
import { readPlates } from '../equipment/plates.ts';
import { STARTING_EQUIPMENT } from '../equipment/starting.ts';
import { receiveEdit } from '../history/from-device.ts';
import { addSession, addSet, editSet, readHistory } from '../history/index.ts';
import { currentRevision } from '../setups/index.ts';
import { saveStrongImport } from '../strong/index.ts';
import { clearTrainingData, type WhatToClear } from './clear.ts';
import { countTrainingData } from './count.ts';

const ann = 1;
const zoe = 2;
const NOW = new Date('2027-01-05T12:00:00.000Z');
const ROWS_FOLDER = 'src/lib/server/db/upgrade/rows';
const WORKOUT_TABLES = ['workout_sessions', 'workout_sets', 'workout_set_versions'];
const OTHER_TRAINING_TABLES = [
	'setup_revisions',
	'setup_proposals',
	'equipment',
	'custom_exercises'
];

let db: Db;
let annsPhone: Device;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: NOW });
	db = createTestDb();
	// The rows that upgrades are tested with fill every table for both people.
	for (const file of globSync('*.sql', { cwd: ROWS_FOLDER }).sort()) {
		db.$client.exec(readFileSync(join(ROWS_FOLDER, file), 'utf8'));
	}
	annsPhone = new Device();
	startSession(db, annsPhone.cookies, ann);
	return () => vi.useRealTimers();
});

type Rows = Record<string, unknown[]>;
type OwnedRow = { userId?: number };

const withoutAnns = (rows: unknown[]) => rows.filter((row) => (row as OwnedRow).userId !== ann);

/** The database as it should be once Ann's rows are gone from these tables. */
const expectedAfter = (before: Rows, emptiedTables: string[]): Rows => ({
	...before,
	...Object.fromEntries(emptiedTables.map((table) => [table, withoutAnns(before[table])])),
	users: (before.users as (typeof users.$inferSelect)[]).map((user) =>
		user.id === ann ? { ...user, workoutsClearedAt: NOW } : user
	)
});

test('the rows cover every table, so nothing that changes can be missed', () => {
	const empty = Object.entries(everyRow(db)).filter(([, rows]) => rows.length === 0);
	expect(empty.map(([table]) => table)).toEqual([]);
});

describe('clearing', () => {
	test('only workouts deletes them, and changes nothing else but the clear time', () => {
		const before = everyRow(db);
		expect(clearTrainingData(db, annsPhone.cookies, 'onlyWorkouts')).toEqual({ cleared: true });
		expect(everyRow(db)).toEqual(expectedAfter(before, WORKOUT_TABLES));
	});

	test('all training data leaves the default setup, under the next number', () => {
		const before = everyRow(db);
		expect(clearTrainingData(db, annsPhone.cookies, 'allTrainingData')).toEqual({ cleared: true });

		const expected = expectedAfter(before, [...WORKOUT_TABLES, ...OTHER_TRAINING_TABLES]);
		expected.users = (expected.users as (typeof users.$inferSelect)[]).map((user) =>
			user.id === ann ? { ...user, platesKg: null } : user
		);
		expected.setup_revisions.push({
			userId: ann,
			// The highest was 2.
			revision: 3,
			setup: defaultSetup,
			createdAt: NOW
		});
		const after = everyRow(db);
		expect(after.setup_revisions).toHaveLength(expected.setup_revisions.length);
		expect(after.setup_revisions).toEqual(expect.arrayContaining(expected.setup_revisions));
		expect({ ...after, setup_revisions: null }).toEqual({ ...expected, setup_revisions: null });

		expect(currentRevision(db, ann).revision).toBe(3);
		const pieces = listEquipment(db, ann).map(({ name, weights }) => ({ name, weights }));
		expect(pieces).toEqual(Object.values(STARTING_EQUIPMENT));
	});

	const barAndPlates = () => ({
		barKg: listEquipment(db, ann).find(({ type }) => type === 'barbell')!.barKg,
		platesKg: readPlates(db, ann)
	});

	test('only workouts leaves the bar weight and plates alone', () => {
		const entered = { barKg: 15, platesKg: [20, 10, 2.5] };
		expect(barAndPlates()).toEqual(entered);
		clearTrainingData(db, annsPhone.cookies, 'onlyWorkouts');
		expect(barAndPlates()).toEqual(entered);
	});

	test('all training data puts the bar weight and plates back to the defaults', () => {
		clearTrainingData(db, annsPhone.cookies, 'allTrainingData');
		expect(barAndPlates()).toEqual({ barKg: DEFAULT_BAR_KG, platesKg: DEFAULT_PLATES_KG });
	});

	test('all training data again goes on counting up', () => {
		clearTrainingData(db, annsPhone.cookies, 'allTrainingData');
		clearTrainingData(db, annsPhone.cookies, 'allTrainingData');
		expect(currentRevision(db, ann).revision).toBe(4);
	});

	test.each<[WhatToClear, string]>([
		['onlyWorkouts', 'BEFORE UPDATE OF workouts_cleared_at ON users'],
		['allTrainingData', 'BEFORE DELETE ON custom_exercises']
	])('%s changes nothing if its last step fails', (whatToClear, lastStep) => {
		db.$client.exec(
			`CREATE TRIGGER fail_last_step ${lastStep} BEGIN SELECT RAISE(ABORT, 'Made-up failure'); END`
		);
		const before = everyRow(db);
		expect(() => clearTrainingData(db, annsPhone.cookies, whatToClear)).toThrow('Made-up failure');
		expect(everyRow(db)).toEqual(before);
	});

	test.each<WhatToClear>(['onlyWorkouts', 'allTrainingData'])(
		'%s with nobody signed in says so and changes nothing',
		(whatToClear) => {
			const before = everyRow(db);
			const result = clearTrainingData(db, new Device().cookies, whatToClear);
			expect(result).toEqual({ notSignedIn: true });
			expect(everyRow(db)).toEqual(before);
		}
	);

	test('the clear time never goes back, even if the clock does', () => {
		clearTrainingData(db, annsPhone.cookies, 'onlyWorkouts');
		vi.setSystemTime(NOW.getTime() - 60_000);
		clearTrainingData(db, annsPhone.cookies, 'onlyWorkouts');
		const { workoutsClearedAt } = db.select().from(users).where(eq(users.id, ann)).get()!;
		expect(workoutsClearedAt).toEqual(NOW);
	});
});

describe('counting', () => {
	const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

	function addWorkoutWithSets(number: number, setCount: number): WorkoutSet[] {
		const startedAt = '2027-01-02T10:00:00.000Z';
		const session = { id: uuid(number), date: '2027-01-02', startedAt, setupDay: 'push' };
		addSession(db, ann, session);
		return Array.from({ length: setCount }, (_, index) => {
			const set = {
				id: uuid(number + 1 + index),
				sessionId: session.id,
				exercise: 'barbell-squat',
				equipment: 'barbell',
				position: 1,
				weightKg: 60,
				fullReps: 5,
				partialReps: 0,
				restPauseReps: 0,
				isWarmup: false,
				reachedFailure: false,
				setupRevision: 1,
				completedAt: startedAt
			};
			addSet(db, ann, set);
			return set;
		});
	}

	test('leaves out what History and Equipment leave out, and writes nothing', () => {
		// The rows already have one workout of Ann's, with one set and one removed set.
		addWorkoutWithSets(100, 2);
		addWorkoutWithSets(200, 0);
		for (const set of addWorkoutWithSets(300, 1)) {
			editSet(db, ann, { id: uuid(999), editedAt: NOW.toISOString(), isRemoved: true, set });
		}
		db.insert(equipment)
			.values({
				userId: ann,
				name: 'Old bar',
				type: 'barbell',
				weights: { listKg: [20] },
				removedAt: NOW
			})
			.run();

		const before = everyRow(db);
		expect(countTrainingData(db, ann)).toEqual({
			workouts: 2,
			sets: 3,
			setupRevisions: 2,
			equipment: 1,
			addedExercises: 1
		});
		expect(everyRow(db)).toEqual(before);
	});

	test('a hidden exercise counts, and nothing is added for someone with no data', () => {
		expect(countTrainingData(db, zoe).addedExercises).toBe(1);

		const { id } = db
			.insert(users)
			.values({ username: 'New', usernameKey: 'new', role: 'member', passwordHash: 'made-up' })
			.returning()
			.get();
		const before = everyRow(db);
		expect(countTrainingData(db, id)).toEqual({
			workouts: 0,
			sets: 0,
			setupRevisions: 0,
			equipment: 0,
			addedExercises: 0
		});
		expect(everyRow(db)).toEqual(before);
	});
});

describe('importing from Strong again', () => {
	const input = {
		workouts: ['2021-03-01T17:00:00', '2021-03-03T17:00:00'].map((startedAt) => ({
			name: 'Push',
			startedAt,
			exercises: [
				{
					name: 'Bench Press (Barbell)',
					sets: [{ weightKg: 60, reps: 8, isWarmUp: false, reachedFailure: false }]
				}
			]
		})),
		choices: new Map([
			['Bench Press (Barbell)', { kind: 'existing', exerciseId: 'barbell-bench-press' } as const]
		]),
		timeZone: 'Europe/Oslo'
	};
	const strongSessions = () => readHistory(db, ann, { from: '2021-01-01', to: '2021-12-31' });

	test.each<WhatToClear>(['onlyWorkouts', 'allTrainingData'])(
		'after %s adds every workout, and its sets can be corrected',
		(whatToClear) => {
			// The import reads the setup, and the made-up one isn't whole.
			db.insert(setupRevisions).values({ userId: ann, revision: 3, setup: defaultSetup }).run();
			saveStrongImport(db, ann, input);
			const before = strongSessions();
			clearTrainingData(db, annsPhone.cookies, whatToClear);
			expect(strongSessions()).toEqual([]);

			const result = saveStrongImport(db, ann, input);
			expect(result).toMatchObject({ counts: { newWorkouts: 2, newSets: 2, existingWorkouts: 0 } });
			expect(strongSessions().map(({ id }) => id)).toEqual(before.map(({ id }) => id));

			const [set] = strongSessions()[0].sets;
			const edit = { isRemoved: false, set: { ...set, fullReps: 9 } };
			const late = { ...edit, id: crypto.randomUUID(), editedAt: NOW.toISOString() };
			expect(receiveEdit(db, ann, late)).toEqual({ clearedAt: NOW });
			expect(strongSessions()[0].sets[0].fullReps).toBe(8);

			const editedAt = new Date(NOW.getTime() + 1).toISOString();
			const since = { ...edit, id: crypto.randomUUID(), editedAt };
			expect(receiveEdit(db, ann, since)).toMatchObject({ isNew: true });
			expect(strongSessions()[0].sets[0].fullReps).toBe(9);
		}
	);
});
