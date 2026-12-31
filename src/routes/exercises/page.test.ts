import type { RequestEvent } from '@sveltejs/kit';
import { beforeEach, expect, test, vi } from 'vitest';
import { addAccount } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import type { UsableExercise } from '#lib/server/exercises/index.ts';
import { actions, load } from './+page.server.ts';

let db: Db;
let userId: number;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(async () => {
	db = createTestDb();
	userId = (await addAccount(db)).id;
});

/** Sends a form to one of the page's actions, as the signed-in person. */
async function send(action: keyof typeof actions, fields: [string, string][]) {
	const body = new URLSearchParams(fields);
	const request = new Request('http://localhost/exercises', { method: 'POST', body });
	const event = { request, locals: { user: { id: userId } } };
	return actions[action](event as unknown as RequestEvent as never);
}

async function customExercises() {
	const event = { locals: { user: { id: userId } } };
	const data = await load(event as unknown as Parameters<typeof load>[0]);
	const { exercises } = data as { exercises: UsableExercise[] };
	return exercises.filter((exercise) => exercise.isCustom);
}

const fields: [string, string][] = [
	['requestId', 'request-1'],
	['name', 'Zercher Carry'],
	['equipment', 'barbell'],
	['mainMuscles', 'abs'],
	['mainMuscles', 'glutes'],
	['secondaryMuscles', 'biceps']
];

test('adds, renames, hides and shows an exercise', async () => {
	await send('add', fields);
	await send('add', fields);
	const added = await customExercises();

	expect(added).toMatchObject([
		{ name: 'Zercher Carry', mainMuscles: ['abs', 'glutes'], secondaryMuscles: ['biceps'] }
	]);

	const id: [string, string] = ['id', added[0].id];
	await send('rename', [id, ['name', 'Zercher Walk']]);
	await send('setHidden', [id, ['isHidden', 'true']]);

	expect(await customExercises()).toMatchObject([{ name: 'Zercher Walk', isHidden: true }]);

	await send('setHidden', [id, ['isHidden', 'false']]);

	expect(await customExercises()).toMatchObject([{ isHidden: false }]);
});

test('says which fields to fix', async () => {
	const result = await send('add', [
		['requestId', 'request-1'],
		['name', ' '],
		['equipment', 'barbell']
	]);

	expect(result).toMatchObject({
		status: 400,
		data: {
			problems: { name: 'Must not be empty', mainMuscles: 'Pick at least one muscle' }
		}
	});
});

test("does not change an exercise the person doesn't have", async () => {
	const result = await send('rename', [
		['id', 'custom-none'],
		['name', 'Mine']
	]);

	expect(result).toMatchObject({ status: 404 });
});
