import { beforeEach, expect, test, vi } from 'vitest';
import type { OfflineDownload } from '#lib/offline/download.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import { addAccount, signedInDevice } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { setupRevisions } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { addEquipment } from '#lib/server/equipment/index.ts';
import { savePlates } from '#lib/server/equipment/plates.ts';
import { createCustomExercise } from '#lib/server/exercises/index.ts';
import { addSession, addSet } from '#lib/server/history/index.ts';
import { clearTrainingData } from '#lib/server/training-data/clear.ts';
import { setWeightUnit } from '#lib/server/weight/unit.ts';
import { fiveByFiveExampleSetup, type Setup } from '#lib/setup/index.ts';
import { GET } from './+server.ts';

let db: Db;
let ann: User;
let ben: User;
vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(async () => {
	db = createTestDb();
	ann = await addAccount(db, 'Ann');
	ben = await addAccount(db, 'Ben');
});

const get = async (user: User | null) => (await GET({ locals: { user } } as never)) as Response;
const download = async (user: User): Promise<OfflineDownload> => (await get(user)).json();

/** Gives them something of their own in every part of the download. */
function fillAccount(user: User, name: string) {
	const added = createCustomExercise(db, user.id, {
		requestId: crypto.randomUUID(),
		name,
		equipment: 'machine',
		mainMuscles: ['chest'],
		secondaryMuscles: []
	});
	expect(added).toHaveProperty('exercise');
	addEquipment(db, user.id, { name, type: 'barbell', weights: { listKg: [102.5] } });
	db.insert(setupRevisions)
		.values({ userId: user.id, revision: 7, setup: { ...fiveByFiveExampleSetup, name } })
		.run();
	const startedAt = '2026-12-01T10:00:00.000Z';
	const session = { id: crypto.randomUUID(), date: '2026-12-01', startedAt, setupDay: name };
	addSession(db, user.id, session);
	addSet(db, user.id, {
		id: crypto.randomUUID(),
		sessionId: session.id,
		exercise: 'barbell-bench-press',
		equipment: 'gone',
		position: 1,
		weightKg: 102.5,
		fullReps: 5,
		partialReps: 0,
		restPauseReps: 0,
		isWarmup: false,
		reachedFailure: false,
		setupRevision: 7,
		completedAt: startedAt
	});
}

test('signed out, it answers 401', async () => {
	expect((await get(null)).status).toBe(401);
});

test("it has all of the person's own data, and nobody else's", async () => {
	fillAccount(ann, 'anns-own');
	fillAccount(ben, 'bens-own');

	const anns = await download(ann);
	expect(anns).toMatchObject({
		accountId: ann.id,
		currentSetup: { revision: 7, setup: { name: 'anns-own' } },
		history: [{ setupDay: 'anns-own', sets: [{ weightKg: 102.5 }] }]
	});
	expect(anns.exercises.map(({ name }) => name)).toContain('Barbell Bench Press');
	expect(anns.exercises.map(({ name }) => name)).toContain('anns-own');
	expect(anns.equipment.map(({ name }) => name)).toContain('anns-own');
	expect(JSON.stringify(anns)).not.toContain('bens-own');
	expect(JSON.stringify(await download(ben))).not.toContain('anns-own');
});

test('weights are in kg whatever unit the person sees', async () => {
	fillAccount(ann, 'anns-own');
	setWeightUnit(db, ann.id, 'lb');

	const { weightUnit, history, equipment } = await download(ann);
	expect(weightUnit).toBe('lb');
	expect(history[0].sets[0].weightKg).toBe(102.5);
	expect(equipment.find(({ name }) => name === 'anns-own')?.weights).toEqual({ listKg: [102.5] });
});

test('it has the plates, and the bar weight of barbells only', async () => {
	const before = await download(ann);
	expect(before.platesKg).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
	for (const { type, barKg } of before.equipment) {
		expect(barKg).toBe(type === 'barbell' ? 20 : undefined);
	}

	savePlates(db, ann.id, [20, 10]);
	addEquipment(db, ann.id, {
		name: 'Short bar',
		type: 'barbell',
		weights: { listKg: [10] },
		barKg: 10
	});
	const { platesKg, equipment } = await download(ann);
	expect(platesKg).toEqual([20, 10]);
	expect(equipment.at(-1)?.barKg).toBe(10);
});

test('it says when the person last cleared their workouts', async () => {
	expect((await download(ann)).workoutsClearedAt).toBeNull();
	clearTrainingData(db, signedInDevice(db, ann).cookies, 'onlyWorkouts');

	const { workoutsClearedAt } = await download(ann);
	expect(Math.abs(Date.parse(workoutsClearedAt!) - Date.now())).toBeLessThan(10_000);
	expect((await download(ben)).workoutsClearedAt).toBeNull();
});

test('a broken setup is sent as it is, with everything else', async () => {
	db.insert(setupRevisions)
		.values({ userId: ann.id, revision: 2, setup: { programme: 3 } as unknown as Setup })
		.run();

	const { currentSetup, exercises } = await download(ann);
	expect(currentSetup).toEqual({ revision: 2, setup: { programme: 3 } });
	expect(exercises.length).toBeGreaterThan(0);
});
