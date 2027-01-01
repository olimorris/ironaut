import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from 'svelte/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { handle } from '../../../hooks.server.ts';
import { startSession } from '#lib/server/auth/sessions.ts';
import { Device, everyRow, redirectOf } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { countTrainingData } from '#lib/server/training-data/count.ts';
import type { PageData } from './$types';
import { actions, load } from './+page.server.ts';
import Page from './+page.svelte';

const ann = 1;
const zoe = 2;
const ROWS_FOLDER = 'src/lib/server/db/upgrade/rows';

let db: Db;
let device: Device;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(() => {
	db = createTestDb();
	// The rows that upgrades are tested with fill every table for both people.
	for (const file of globSync('*.sql', { cwd: ROWS_FOLDER }).sort()) {
		db.$client.exec(readFileSync(join(ROWS_FOLDER, file), 'utf8'));
	}
	device = new Device();
	startSession(db, device.cookies, ann);
});

/** Sends a request through the hook to `route`, as a browser does. Returns what the route did. */
async function send<Result>(
	from: Device,
	route: (event: never) => Result,
	form?: Record<string, string>
) {
	let result: Awaited<Result> | undefined;
	const redirectedTo = await redirectOf(() =>
		handle({
			event: from.event('/settings/clear-data', form),
			resolve: async (event) => {
				result = await route(event as never);
				return new Response();
			}
		})
	);
	return { result, redirectedTo };
}

/** The page's HTML, as it is when opened or after the form is answered with `form`. */
async function openPage(form: object | null = null) {
	const { result } = await send(device, load);
	const props = { data: result as PageData, form, params: {} };
	const { body } = render(Page, { props: props as never });
	return body.replaceAll('&#39;', "'").replaceAll('&quot;', '"');
}

async function clear(form: Record<string, string>, from = device) {
	const { result, redirectedTo } = await send(from, actions.default, form);
	return { result: result as Record<string, unknown> | undefined, redirectedTo };
}

test('needs sign-in, to see and to clear', async () => {
	const before = everyRow(db);
	const signedOut = { result: undefined, redirectedTo: '/sign-in' };
	const form = { whatToClear: 'allTrainingData', confirmation: 'clear' };

	expect(await send(new Device(), load)).toEqual(signedOut);
	expect(await clear(form, new Device())).toEqual(signedOut);
	expect(everyRow(db)).toEqual(before);
});

test('has a title and a way back to Settings', async () => {
	const body = await openPage();

	expect(body).toMatch(/<h1[^>]*>Clear data<\/h1>/);
	expect(body).toMatch(/<a[^>]*aria-label="Back to settings"[^>]*>/);
});

test('offers both choices with neither selected, and says what all training data means', async () => {
	const body = await openPage();

	const choices = body
		.match(/<input[^>]*>/g)!
		.filter((input) => input.includes('name="whatToClear"'));
	expect(choices.map((input) => input.match(/value="([^"]*)"/)?.[1])).toEqual([
		'onlyWorkouts',
		'allTrainingData'
	]);
	expect(choices.join()).not.toContain('checked');
	expect(body).toContain('Only workouts');
	expect(body).toContain('All training data means workouts, setup, equipment and added exercises.');
	// What will go is shown once something is chosen, which the browser test covers.
	expect(body).not.toContain('What will go');
});

test('says what stays and what still holds the data, before the button', async () => {
	const body = await openPage();

	const button = body.indexOf('type="submit"');
	for (const words of [
		"You can't undo this in the app",
		'Your account, sign-in, connected apps and weight unit stay',
		'brings back the default setup and equipment',
		'Server backups still hold the old data for a while'
	]) {
		expect(body.indexOf(words), words).toBeGreaterThan(-1);
		expect(body.indexOf(words), words).toBeLessThan(button);
	}
});

test('says which word to type, and the button starts disabled', async () => {
	const body = await openPage();

	expect(body).toContain('Type "clear" to confirm');
	expect(body).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
});

const noChoice = 'Choose what to clear.';
const noWord = 'Type "clear" to confirm.';

test.each<[Record<string, string>, string | undefined, string | undefined]>([
	[{ whatToClear: 'onlyWorkouts' }, undefined, noWord],
	[{ whatToClear: 'onlyWorkouts', confirmation: '' }, undefined, noWord],
	[{ whatToClear: 'allTrainingData', confirmation: 'delete' }, undefined, noWord],
	[{ whatToClear: 'allTrainingData', confirmation: 'clear all' }, undefined, noWord],
	[{ confirmation: 'clear' }, noChoice, undefined],
	[{ whatToClear: 'everything', confirmation: 'clear' }, noChoice, undefined],
	[{}, noChoice, noWord]
])('%o gets a 400, changes nothing and says why', async (form, whatToClear, confirmation) => {
	const before = everyRow(db);

	const { result } = await clear(form);

	expect(result).toMatchObject({ status: 400 });
	expect(result!.data).toEqual({ problems: { whatToClear, confirmation } });
	expect(everyRow(db)).toEqual(before);
	const body = await openPage(result!.data as object);
	for (const problem of [whatToClear, confirmation]) {
		if (problem) expect(body).toContain(problem);
	}
});

describe('a confirmed request', () => {
	test.each([
		['onlyWorkouts', 'Your workouts were cleared.'],
		['allTrainingData', 'All your training data was cleared.']
	])('%s clears only that, for this person only', async (whatToClear, words) => {
		const annsBefore = countTrainingData(db, ann);
		const zoesBefore = countTrainingData(db, zoe);
		expect(annsBefore.workouts).toBeGreaterThan(0);

		const { result } = await clear({ whatToClear, confirmation: '  Clear ' });

		expect(result).toEqual({ cleared: whatToClear });
		expect(countTrainingData(db, zoe)).toEqual(zoesBefore);
		const after = countTrainingData(db, ann);
		expect(after).toMatchObject({ workouts: 0, sets: 0 });
		expect(after.addedExercises).toBe(
			whatToClear === 'onlyWorkouts' ? annsBefore.addedExercises : 0
		);
		expect((await send(device, load)).result).toEqual({ counts: after });
		expect(await openPage(result!)).toContain(words);
	});

	test('ignores a person named in the form', async () => {
		const zoesBefore = countTrainingData(db, zoe);

		await clear({ whatToClear: 'onlyWorkouts', confirmation: 'clear', userId: String(zoe) });

		expect(countTrainingData(db, zoe)).toEqual(zoesBefore);
		expect(countTrainingData(db, ann).workouts).toBe(0);
	});
});
