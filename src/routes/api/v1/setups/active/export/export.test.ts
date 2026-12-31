import type { RequestEvent } from '@sveltejs/kit';
import { beforeEach, expect, test, vi } from 'vitest';
import { startSession } from '#lib/server/auth/sessions.ts';
import { addAccount, Device, PASSWORD } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import {
	equipment,
	sessions,
	setupProposals,
	setupRevisions,
	users,
	workoutSessions,
	workoutSets
} from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { createCustomExercise, updateCustomExercise } from '#lib/server/exercises/index.ts';
import {
	defaultSetup,
	setupExportSchema,
	validateSetup,
	type Setup,
	type SetupExport
} from '#lib/setup/index.ts';
import { exerciseIds } from '#lib/exercises/index.ts';
import { GET } from './+server.ts';

let db: Db;
let annId: number;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(async () => {
	db = createTestDb();
	annId = (await addAccount(db, 'Zelda-Username')).id;
});

function addExercise(userId: number, name: string): string {
	const added = createCustomExercise(db, userId, {
		requestId: `request-${name}`,
		name,
		equipment: 'cable',
		mainMuscles: ['lats'],
		secondaryMuscles: ['biceps']
	});
	if (!('exercise' in added)) throw new Error('The test exercise was refused');
	return added.exercise.id;
}

/** The default setup, using these exercises in place of the first ones on its push and pull days. */
function setupUsing(pushId: string, pullId: string): Setup {
	const setup = structuredClone(defaultSetup);
	setup.programme.days.push.exercises[0].exercise = pushId;
	setup.programme.days.pull.exercises[0].exercise = pullId;
	return setup;
}

function saveSetup(userId: number, setup: Setup) {
	db.insert(setupRevisions).values({ userId, revision: 1, setup }).run();
}

async function exportAs(userId: number) {
	const response = await GET({ locals: { user: { id: userId } } } as unknown as RequestEvent<
		Record<string, never>,
		'/api/v1/setups/active/export'
	>);
	const text = await response.text();
	return { response, text, file: JSON.parse(text) as SetupExport };
}

function expectImportable(file: SetupExport) {
	expect(setupExportSchema.parse(file)).toEqual(file);
	const ids = new Set([...exerciseIds, ...file.exercises.map(({ id }) => id)]);
	expect(validateSetup(file.setup, ids)).toMatchObject({ ok: true });
}

test('is a JSON attachment of the active setup, with no custom exercises to list', async () => {
	addExercise(annId, 'Unused');

	const { response, file } = await exportAs(annId);

	expect(response.status).toBe(200);
	expect(response.headers.get('content-type')).toBe('application/json');
	expect(response.headers.get('content-disposition')).toBe(
		'attachment; filename="ironaut-setup.json"'
	);
	expect(file).toEqual({ format: 'ironaut-export/1', setup: defaultSetup, exercises: [] });
	expectImportable(file);
});

test('lists each custom exercise the setup uses once, hidden ones too', async () => {
	const id = addExercise(annId, 'Kneeling Pulldown');
	addExercise(annId, 'Unused');
	updateCustomExercise(db, annId, id, { isHidden: true });
	saveSetup(annId, setupUsing(id, id));

	const { file } = await exportAs(annId);

	expect(file.exercises).toEqual([
		{
			id,
			name: 'Kneeling Pulldown',
			equipment: 'cable',
			mainMuscles: ['lats'],
			secondaryMuscles: ['biceps']
		}
	]);
	expectImportable(file);
});

test("holds nothing else about the person, and nothing of anyone else's", async () => {
	const id = addExercise(annId, 'Kneeling Pulldown');
	saveSetup(annId, setupUsing(id, 'barbell-row'));
	const bobId = (await addAccount(db, 'Bob')).id;
	saveSetup(bobId, { ...defaultSetup, name: "Bob's setup" });

	startSession(db, new Device().cookies, annId);
	startSession(db, new Device().cookies, annId);
	db.insert(equipment)
		.values({
			id: 'secret-equipment-id',
			userId: annId,
			name: 'Secret Gym Stack',
			type: 'cable',
			weights: { lowestKg: 7.77, highestKg: 177.77, stepKg: 3.33 }
		})
		.run();
	db.insert(workoutSessions)
		.values({
			userId: annId,
			id: 'secret-session-id',
			date: '2001-02-03',
			startedAt: new Date(),
			setupDay: 'push'
		})
		.run();
	db.insert(workoutSets)
		.values({
			userId: annId,
			id: 'secret-set-id',
			sessionId: 'secret-session-id',
			exercise: id,
			equipment: 'secret-equipment-id',
			position: 1,
			weightKg: 137.25,
			fullReps: 9,
			partialReps: 0,
			restPauseReps: 0,
			isWarmup: false,
			reachedFailure: false,
			setupRevision: 1,
			completedAt: new Date()
		})
		.run();
	db.insert(setupProposals)
		.values({ userId: annId, baseRevision: 1, setup: { ...defaultSetup, name: 'Unapproved' } })
		.run();

	const { text, file } = await exportAs(annId);

	expect(Object.keys(file)).toEqual(['format', 'setup', 'exercises']);
	expect(file.setup).toEqual(setupUsing(id, 'barbell-row'));
	expectImportable(file);
	const account = db.select().from(users).all()[0];
	const keys = db.select().from(sessions).all();
	const privateValues = [
		'Zelda',
		'zelda',
		'@example.com',
		PASSWORD,
		account.passwordHash,
		...keys.map(({ tokenHash }) => tokenHash),
		'secret-',
		'Secret Gym',
		'7.77',
		'3.33',
		'137.25',
		'2001-02-03',
		'request-',
		'userId',
		'Bob',
		'Unapproved'
	];
	expect(keys).toHaveLength(2);
	for (const value of privateValues) expect(text).not.toContain(value);
});

test("the file's schema rejects unknown fields at the top level and in an exercise", async () => {
	const id = addExercise(annId, 'Kneeling Pulldown');
	saveSetup(annId, setupUsing(id, 'barbell-row'));
	const { file } = await exportAs(annId);

	expect(setupExportSchema.safeParse({ ...file, username: 'Ann' }).success).toBe(false);
	const exercises = [{ ...file.exercises[0], isHidden: false }];
	expect(setupExportSchema.safeParse({ ...file, exercises }).success).toBe(false);
});

test("answers 409 when the setup's format can't be read", async () => {
	saveSetup(annId, { schema: 'made-up/unknown' } as unknown as Setup);

	const { response, file } = await exportAs(annId);

	expect(response.status).toBe(409);
	expect(file).toEqual({ message: expect.any(String) });
});
