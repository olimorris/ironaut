import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { startSession } from '../auth/sessions.ts';
import { addAccount, Device } from '../auth/testing.ts';
import type { Db } from '../db/index.ts';
import { customExercises, setupProposals, setupRevisions } from '../db/schema.ts';
import { createTestDb } from '../db/testing.ts';
import { createCustomExercise, updateCustomExercise } from '../exercises/index.ts';
import { supersetSetup } from '../../setup/fixtures.ts';
import { defaultSetup, type Setup, type SetupExport } from '../../setup/index.ts';
import { approveProposal, rejectProposal, restoreRevision } from './decide.ts';
import { exportActiveSetup } from './export.ts';
import { readSetupFileBody } from './http.ts';
import { importSetup, MAX_SETUP_FILE_BYTES } from './import.ts';
import { currentRevision, readProposal } from './index.ts';

// A made-up older format, which calls the setup's name `title`.
vi.mock(import('../../setup/migrations.ts'), () => ({
	formatMigrations: [
		{ from: 'made-up/1', migrate: ({ title, ...rest }) => ({ ...rest, name: title }) }
	]
}));

let db: Db;
let annId: number;
let ann: Device;

beforeEach(async () => {
	db = createTestDb();
	({ id: annId, device: ann } = await signedIn('Ann'));
});

async function signedIn(username: string) {
	const device = new Device();
	const { id } = await addAccount(db, username);
	startSession(db, device.cookies, id);
	return { id, device };
}

const FILE_ID = 'custom-0123456789abcdef';

const pulldown: SetupExport['exercises'][number] = {
	id: FILE_ID,
	name: 'Kneeling Pulldown',
	equipment: 'cable',
	mainMuscles: ['lats'],
	secondaryMuscles: ['biceps', 'traps']
};

/** The default setup, with this exercise first on its pull day. */
function setupUsing(exerciseId: string): Setup {
	const setup = structuredClone(defaultSetup);
	setup.programme.days.pull.exercises[0].exercise = exerciseId;
	return setup;
}

function exportFile(overrides: Record<string, unknown> = {}) {
	return {
		format: 'ironaut-export/1',
		setup: setupUsing(FILE_ID),
		exercises: [pulldown],
		...overrides
	};
}

const bytes = (file: unknown) =>
	new TextEncoder().encode(typeof file === 'string' ? file : JSON.stringify(file));

function imported(file: unknown = exportFile(), userId = annId) {
	const result = importSetup(db, userId, bytes(file));
	if ('refusal' in result) throw new Error(JSON.stringify(result.refusal));
	return result.proposal;
}

function refused(file: unknown) {
	const result = importSetup(db, annId, bytes(file));
	if (!('refusal' in result)) throw new Error('The file was accepted');
	return result.refusal;
}

const ownExercises = (userId = annId) =>
	db.select().from(customExercises).where(eq(customExercises.userId, userId)).all();

const currentSetup = (userId = annId) => currentRevision(db, userId).setup;
const pullExercise = (setup: Setup) => setup.programme.days.pull.exercises[0].exercise;

/** Gives an account a custom exercise under a chosen ID. */
function addOwnExercise(userId: number, fields: Partial<typeof pulldown> = {}) {
	db.insert(customExercises)
		.values({ ...pulldown, ...fields, userId, requestId: `test-${userId}` })
		.run();
}

test('importing makes one proposal and nothing else', () => {
	const proposal = imported();

	expect(proposal).toMatchObject({ status: 'waiting', baseRevision: 1, isOutOfDate: false });
	expect(proposal.exercisesToAdd).toEqual([pulldown]);
	expect(proposal.changes).toContain('Kneeling Pulldown: added to "Pull", ' + pullDayText());
	expect(db.select().from(setupProposals).all()).toHaveLength(1);
	expect(ownExercises()).toEqual([]);
	expect(currentSetup()).toEqual(defaultSetup);
});

/** How `describeChanges` words the first exercise on the default pull day. */
function pullDayText() {
	const { sets, repRange, progression, warmup } = defaultSetup.programme.days.pull.exercises[0];
	const warmupText = warmup ? `warm-up "${warmup}", ` : '';
	return `${sets} sets, ${repRange[0]} to ${repRange[1]} reps, ${warmupText}progression "${progression}"`;
}

test('approving adds the exercises for that person only, and undoing keeps them', async () => {
	const bob = await signedIn('Bob');

	approveProposal(db, ann.cookies, imported().id);

	expect(currentSetup()).toEqual(setupUsing(FILE_ID));
	expect(ownExercises()).toMatchObject([pulldown]);
	expect(ownExercises(bob.id)).toEqual([]);

	restoreRevision(db, ann.cookies, 1);

	expect(currentSetup()).toEqual(defaultSetup);
	expect(ownExercises()).toMatchObject([pulldown]);
});

test('rejecting adds no exercises', () => {
	const { id } = imported();

	rejectProposal(db, ann.cookies, id);

	expect(ownExercises()).toEqual([]);
	expect(readProposal(db, annId, id)).toMatchObject({ exercisesToAdd: [] });
});

test.each(['setup_revisions', 'custom_exercises'])(
	'approving saves nothing if adding to %s fails',
	(table) => {
		const { id } = imported();
		currentRevision(db, annId);
		db.$client.exec(
			`CREATE TRIGGER fail BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT, 'No'); END`
		);

		expect(() => approveProposal(db, ann.cookies, id)).toThrow();

		expect(ownExercises()).toEqual([]);
		expect(db.select().from(setupRevisions).all()).toHaveLength(1);
		expect(readProposal(db, annId, id)).toMatchObject({ status: 'waiting' });
	}
);

test('only adds the exercises that the setup uses', () => {
	const unused = { ...pulldown, id: 'custom-ffffffffffffffff', name: 'Unused' };

	expect(imported(exportFile({ exercises: [pulldown, unused] })).exercisesToAdd).toEqual([
		pulldown
	]);
});

describe('an exercise ID that is already in use', () => {
	test('reuses an identical exercise, whatever order its muscles are in', () => {
		addOwnExercise(annId, { secondaryMuscles: ['traps', 'biceps'] });
		updateCustomExercise(db, annId, FILE_ID, { isHidden: true });
		const before = ownExercises();

		const proposal = imported();

		expect(proposal.exercisesToAdd).toEqual([]);
		approveProposal(db, ann.cookies, proposal.id);
		expect(ownExercises()).toEqual(before);
		expect(pullExercise(currentSetup())).toBe(FILE_ID);
	});

	test.each([
		['name', { name: 'Something else' }],
		['equipment', { equipment: 'machine' }],
		['main muscles', { mainMuscles: ['traps'] }],
		['secondary muscles', { secondaryMuscles: [] }]
	] as const)('gives a new ID when the %s differs', (_, difference) => {
		addOwnExercise(annId, difference as Partial<typeof pulldown>);
		const before = ownExercises();
		const setup = setupUsing(FILE_ID);
		setup.programme.days.push.exercises[0].exercise = FILE_ID;

		const proposal = imported(exportFile({ setup }));

		const [added] = proposal.exercisesToAdd;
		expect(added.id).toMatch(/^custom-[0-9a-f]{16}$/);
		expect(added.id).not.toBe(FILE_ID);
		expect(pullExercise(proposal.setup)).toBe(added.id);
		expect(proposal.setup.programme.days.push.exercises[0].exercise).toBe(added.id);
		approveProposal(db, ann.cookies, proposal.id);
		expect(ownExercises()).toHaveLength(2);
		expect(ownExercises()).toContainEqual(before[0]);
	});

	test("gives a new ID when it's someone else's, even if theirs is identical", async () => {
		const bob = await signedIn('Bob');
		addOwnExercise(bob.id);

		const proposal = imported();

		expect(pullExercise(proposal.setup)).not.toBe(FILE_ID);
		approveProposal(db, ann.cookies, proposal.id);
		expect(ownExercises()).toHaveLength(1);
		expect(ownExercises(bob.id)).toHaveLength(1);
	});

	test('is settled again when the ID was taken after importing', async () => {
		const { id } = imported();
		addOwnExercise((await signedIn('Bob')).id);

		approveProposal(db, ann.cookies, id);

		const [added] = ownExercises();
		expect(added.id).not.toBe(FILE_ID);
		expect(added.name).toBe('Kneeling Pulldown');
		expect(pullExercise(currentSetup())).toBe(added.id);
		expect(pullExercise(readProposal(db, annId, id)!.setup)).toBe(added.id);
	});

	test('leaves a reused exercise alone when it was renamed after importing', () => {
		addOwnExercise(annId);
		const { id } = imported();
		updateCustomExercise(db, annId, FILE_ID, { name: 'Renamed' });

		expect(readProposal(db, annId, id)!.exercisesToAdd).toEqual([pulldown]);
		approveProposal(db, ann.cookies, id);

		expect(
			ownExercises()
				.map(({ name }) => name)
				.sort()
		).toEqual(['Kneeling Pulldown', 'Renamed']);
		expect(pullExercise(currentSetup())).not.toBe(FILE_ID);
	});

	const SWAP =
		'Uses a new exercise, "Kneeling Pulldown", in place of your exercise "Renamed", which you keep but the new setup doesn\'t use';
	const rename = () => updateCustomExercise(db, annId, FILE_ID, { name: 'Renamed' });
	const changesOf = (id: number) => readProposal(db, annId, id)!.changes;

	test('says that approving swaps a renamed exercise, even if nothing else changes', () => {
		addOwnExercise(annId);
		db.insert(setupRevisions)
			.values({ userId: annId, revision: 1, setup: setupUsing(FILE_ID) })
			.run();
		const { id } = imported();
		expect(changesOf(id)).toEqual([]);

		rename();

		expect(changesOf(id)).toEqual([SWAP]);
	});

	test('says nothing of a swap once the proposal is out of date or decided', () => {
		addOwnExercise(annId);
		const approved = imported().id;
		const outOfDate = imported().id;
		const rejected = imported().id;
		rename();
		expect(changesOf(rejected)).toContain(SWAP);

		rejectProposal(db, ann.cookies, rejected);
		approveProposal(db, ann.cookies, approved);

		for (const id of [approved, outOfDate, rejected]) {
			expect(changesOf(id)).not.toContain(SWAP);
		}
	});

	test("says nothing of a swap when the ID is someone else's", async () => {
		const { id } = imported();
		addOwnExercise((await signedIn('Bob')).id, { name: 'Renamed' });

		expect(changesOf(id).join()).not.toContain('in place of');
	});
});

test('a setup exported from one account matches after importing into another', async () => {
	const added = createCustomExercise(db, annId, {
		requestId: 'one',
		name: pulldown.name,
		equipment: pulldown.equipment,
		mainMuscles: pulldown.mainMuscles,
		secondaryMuscles: pulldown.secondaryMuscles
	});
	if (!('exercise' in added)) throw new Error('The test exercise was refused');
	db.insert(setupRevisions)
		.values({ userId: annId, revision: 1, setup: setupUsing(added.exercise.id) })
		.run();
	const bob = await signedIn('Bob');

	const proposal = imported(exportActiveSetup(db, annId), bob.id);
	approveProposal(db, bob.device.cookies, proposal.id);

	// Ann's account has the ID on this server, so Bob's copy gets another.
	const [bobs] = ownExercises(bob.id);
	expect(currentSetup(bob.id)).toEqual(setupUsing(bobs.id));
	expect(exportActiveSetup(db, bob.id)!.exercises).toEqual([{ ...pulldown, id: bobs.id }]);
});

test('notes, rests, supersets and the workout style come through an export unchanged', async () => {
	db.insert(setupRevisions).values({ userId: annId, revision: 1, setup: supersetSetup() }).run();
	const bob = await signedIn('Bob');

	const file = exportActiveSetup(db, annId)!;

	expect(file.format).toBe('ironaut-export/1');
	expect(imported(file, bob.id).setup).toEqual(supersetSetup());
});

describe('formats', () => {
	const olderSetup = () => {
		const { name, ...rest } = setupUsing(FILE_ID);
		return { ...rest, title: name, schema: 'made-up/1' };
	};

	test('migrates an older setup before checking it', () => {
		expect(imported(exportFile({ setup: olderSetup() })).setup).toEqual(setupUsing(FILE_ID));
	});

	test.each(['ironaut/2', 'made-up/unknown'])('refuses the setup format %s', (schema) => {
		const refusal = refused(exportFile({ setup: { ...setupUsing(FILE_ID), schema } }));

		expect(refusal.message).toContain("doesn't know that file's setup format");
		expect(refusal.errors[0]).toMatchObject({ path: 'setup.schema' });
		expect(refusal.errors[0].message).toContain(schema);
	});

	test('refuses a newer export format, even with a shape this version cannot read', () => {
		const refusal = refused({ format: 'ironaut-export/2', somethingNew: true });

		expect(refusal.message).toContain('doesn\'t know the export format "ironaut-export/2"');
	});

	test('refuses a setup that the migration breaks', () => {
		const setup = { ...olderSetup(), title: 7 };

		expect(refused(exportFile({ setup })).errors).toEqual([
			{ path: 'setup.name', message: 'Must be text' }
		]);
	});
});

/** An exercise in a file, with something wrong with it. */
const badExercise = (fields: Record<string, unknown>) =>
	exportFile({ exercises: [{ ...pulldown, ...fields }] });

const deeplyNested = `${'['.repeat(100_000)}${']'.repeat(100_000)}`;

test.each<[string, unknown]>([
	['is empty', ''],
	["isn't JSON", '{"format":'],
	['is a list', []],
	['is null', 'null'],
	['has no format', { setup: defaultSetup, exercises: [] }],
	['has an unknown field', exportFile({ username: 'Ann' })],
	['has an unknown field in the setup', exportFile({ setup: { ...defaultSetup, extra: 1 } })],
	['has an unknown field in an exercise', badExercise({ isHidden: true })],
	['has a __proto__ field', '{"__proto__":{},"format":"ironaut-export/1"}'],
	['has no setup', { format: 'ironaut-export/1', exercises: [] }],
	['has a setup that is not an object', exportFile({ setup: 'push' })],
	['uses an exercise it does not list', exportFile({ exercises: [] })],
	['lists an ID twice', exportFile({ exercises: [pulldown, pulldown] })],
	['has a built-in ID for an exercise', badExercise({ id: 'barbell-row' })],
	['has a blank exercise name', badExercise({ name: '   ' })],
	['has a long exercise name', badExercise({ name: 'a'.repeat(101) })],
	['has a line break in an exercise name', badExercise({ name: 'One\nTwo' })],
	['lists a muscle twice', badExercise({ secondaryMuscles: ['lats'] })],
	['has no main muscle', badExercise({ mainMuscles: [] })],
	['is nested very deeply', deeplyNested],
	[
		'has a deeply nested format',
		`{"format":"ironaut-export/1","setup":{"schema":${deeplyNested}}}`
	],
	[
		'has a huge number of mistakes',
		exportFile({ exercises: Array.from({ length: 200_000 }, () => 1) })
	]
])('refuses a file that %s, and stores nothing', (_, file) => {
	vi.spyOn(console, 'error').mockImplementation(() => {});

	const refusal = refused(file);

	expect(refusal.message).not.toBe('');
	expect(refusal.errors.length).toBeLessThanOrEqual(20);
	expect(db.select().from(setupProposals).all()).toEqual([]);
	expect(db.select().from(setupRevisions).all()).toEqual([]);
	expect(ownExercises()).toEqual([]);
});

test('refuses a file over 1 MB before reading it as JSON', () => {
	const tooLarge = 'x'.repeat(MAX_SETUP_FILE_BYTES + 1);
	const largest = JSON.stringify(exportFile()).padEnd(MAX_SETUP_FILE_BYTES, ' ');

	expect(refused(tooLarge).reason).toBe('tooLarge');
	expect(imported(largest)).toMatchObject({ status: 'waiting' });
});

// Cancelling a request's body resets the connection, so the sender never sees why it was refused.
test("doesn't cancel a body that is too large, so that the reply arrives", async () => {
	let cancelled = false;
	const body = new ReadableStream<Uint8Array>({
		pull(controller) {
			controller.enqueue(new Uint8Array(MAX_SETUP_FILE_BYTES));
		},
		cancel() {
			cancelled = true;
		}
	});
	const request = new Request('http://localhost/api/v1/setups/import', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body,
		duplex: 'half'
	} as RequestInit);

	const result = await readSetupFileBody(request);

	expect('refusal' in result && result.refusal.status).toBe(413);
	expect(cancelled).toBe(false);
});
