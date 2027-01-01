import type { RequestEvent } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { addAccount, everyRow } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { listUserExercises } from '#lib/server/exercises/index.ts';
import { readHistory } from '#lib/server/history/index.ts';
import type { ExerciseChoice } from '#lib/server/strong/index.ts';
import { setWeightUnit, weightUnit } from '#lib/server/weight/unit.ts';
import { suggestExercise } from '#lib/strong/index.ts';
import type { PageData } from './$types';
import { actions, load } from './+page.server.ts';
import Page from './+page.svelte';
import { MAX_FILE_BYTES, TOO_BIG, toForm, type Upload } from './upload.ts';

let db: Db;
let ann: number;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(async () => {
	db = createTestDb();
	ann = (await addAccount(db, 'Ann')).id;
});

const HEADINGS = 'Date,Workout Name,Exercise Name,Set Order,Weight,Reps';

/** A made-up export with one row for each `[day, exercise, weight]`. */
const exportOf = (...sets: [day: string, exercise: string, weight: number][]) =>
	[
		HEADINGS,
		...sets.map(
			([day, exercise, weight], i) => `${day} 10:00:00,Push,${exercise},${i + 1},${weight},5`
		)
	].join('\n');

const FIRST = exportOf(
	['2026-01-05', 'Bench', 100],
	['2026-01-05', 'Log press', 40],
	['2026-01-07', 'Sled', 60],
	['2026-01-09', 'Bench', 100]
);

const choices = new Map<string, ExerciseChoice>([
	['Bench', { kind: 'existing', exerciseId: 'barbell-bench-press' }],
	[
		'Log press',
		{ kind: 'new', exercise: { name: 'Log press', equipment: 'barbell', mainMuscles: ['chest'] } }
	],
	['Sled', { kind: 'leaveOut' }]
]);

const upload: Upload = { text: FIRST, unit: 'kg', timeZone: 'Europe/Oslo', choices };

type Reply = Record<string, unknown> & { status?: number; data?: { problem: string } };

async function post(action: keyof typeof actions, body: FormData) {
	const request = new Request('http://localhost/settings/import', {
		method: 'POST',
		body
	});
	const event = { request, locals: { user: { id: ann } } };
	return (await actions[action](event as unknown as RequestEvent as never)) as Reply;
}

const send = async (action: keyof typeof actions, changes: Partial<Upload> = {}) =>
	post(action, (await toForm({ ...upload, ...changes }))!);

const history = () => readHistory(db, ann, { from: '0000-01-01', to: '9999-12-31' });
const ownExercises = () => listUserExercises(db, ann).filter(({ isCustom }) => isCustom);

async function openData() {
	const event = { locals: { user: { id: ann } } };
	return (await load(event as unknown as Parameters<typeof load>[0])) as PageData;
}

test("the page starts at choosing a file, with the person's unit", async () => {
	setWeightUnit(db, ann, 'lb');

	const data = await openData();
	const body = render(Page, { props: { data } as never }).body;

	expect(body).toContain('href="/settings"');
	expect(body).toContain('type="file"');
	const lb = body.match(/<input[^>]*value="lb"[^>]*>/)?.[0];
	expect(lb).toContain('checked');
});

test('the preview stores nothing, and its numbers are what the import then does', async () => {
	const before = everyRow(db);

	const preview = await send('preview');

	expect(everyRow(db)).toEqual(before);
	expect(preview).toEqual({
		counts: {
			newWorkouts: 2,
			newSets: 3,
			existingWorkouts: 0,
			leftOutExercises: [{ name: 'Sled', sets: 1 }]
		},
		// The workout on the 7th has only an exercise that's left out.
		firstDate: '2026-01-05',
		lastDate: '2026-01-09',
		newExercises: ['Log press']
	});

	const imported = await send('import');

	expect(imported.counts).toEqual(preview.counts);
	expect(history().map(({ date, sets }) => [date, sets.length])).toEqual([
		['2026-01-05', 2],
		['2026-01-09', 1]
	]);
	expect(ownExercises().map(({ name }) => name)).toEqual(['Log press']);
});

test('the unit picked for the file is used, and their setting is left alone', async () => {
	await send('import', { unit: 'lb' });

	expect(history()[0].sets[0].weightKg).toBeCloseTo(45.359237);
	expect(weightUnit(db, ann)).toBe('kg');
});

test('importing again adds only what is new, and matches the exercise added before', async () => {
	await send('import');
	const again = await send('import');
	expect(again.counts).toMatchObject({ newWorkouts: 0, newSets: 0, existingWorkouts: 2 });
	expect(ownExercises()).toHaveLength(1);

	const added = suggestExercise('Log press', (await openData()).exercises);
	expect(added?.id).toBe(ownExercises()[0].id);

	const newer = `${FIRST}\n2026-02-01 10:00:00,Push,Bench,1,105,5`;
	const preview = await send('preview', { text: newer });
	expect(preview).toMatchObject({
		counts: { newWorkouts: 1, newSets: 1, existingWorkouts: 2 },
		firstDate: '2026-02-01',
		lastDate: '2026-02-01',
		newExercises: []
	});
});

test.each([
	['empty', '', 'This file is empty.'],
	['not from Strong', 'name,age\nAnn,40', "This isn't a Strong export"]
])('a file that is %s is refused and stores nothing', async (_, text, problem) => {
	const before = everyRow(db);

	const reply = await send('import', { text });

	expect(reply.status).toBe(400);
	expect(reply.data?.problem).toContain(problem);
	expect(everyRow(db)).toEqual(before);
});

test('a name without a choice is refused', async () => {
	const reply = await send('import', { choices: new Map() });

	expect(reply.status).toBe(400);
	expect(reply.data?.problem).toContain('Choose what to do with "Bench"');
	expect(history()).toEqual([]);
});

describe('a file that is too big', () => {
	test('is not expanded past the cap', async () => {
		const reply = await send('import', { text: 'a'.repeat(MAX_FILE_BYTES + 1) });

		expect(reply).toMatchObject({ status: 413, data: { problem: TOO_BIG } });
	});

	test("is explained when the server's own limit stops it", async () => {
		// As adapter-node fails the read of a body that's over `BODY_SIZE_LIMIT`.
		const request = {
			formData: () => Promise.reject(Object.assign(new Error(), { status: 413 }))
		};
		const event = { request, locals: { user: { id: ann } } };

		const reply = await actions.import(event as unknown as RequestEvent as never);

		expect(reply).toMatchObject({ status: 413, data: { problem: TOO_BIG } });
	});

	test('is not sent at all when it stays big compressed', async () => {
		const noise = Array.from({ length: 100_000 }, () => crypto.randomUUID()).join('');

		expect(await toForm({ ...upload, text: noise })).toBeUndefined();
	});
});
