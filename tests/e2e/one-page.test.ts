import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
import { ALL_DUO_POSITIONS } from './duo.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// A whole workout on the screen that shows every exercise and set on one page.

const BENCH = 'Barbell Bench Press';
const PRESS = 'Dumbbell Shoulder Press';

const { warmups, programme } = defaultSetup;
/** Every row of the Push day: each exercise's warm-ups and working sets. */
const PUSH_ROWS = programme.days.push.exercises.reduce(
	(rows, { sets, warmup }) => rows + sets + (warmup ? warmups[warmup].length : 0),
	0
);

let server: Server;
let person: Person;

beforeEach(async () => {
	server = await startServer();
	person = await Person.signUp(server, {
		username: 'Ann',
		email: 'ann@example.org',
		password: 'correct horse battery'
	});
});

afterEach(async () => {
	await person?.close();
	await server?.stop();
});

async function switchToOnePage() {
	await person.open('/workouts');
	await person.tapButton('Switch to the whole workout on one page');
	await person.sees('Switched the workout screen');
}

async function startPush() {
	await person.open('/');
	await person.tapButton('Start Push');
	await person.sees('Finish workout');
}

const weightOf = (row: string) => `Weight in kg for ${row}`;
const repsOf = (row: string) => `Reps for ${row}`;
const tick = (row: string) => person.tapButton(`${row} done`);

async function giveStartingWeight(exercise: string, weight: string) {
	await person.retype(`Starting weight for ${exercise} (kg)`, weight);
	// The one form for this exercise.
	await person.tap(`section.exercise:has(input:focus) button[type="submit"]`);
	await vi.waitFor(async () =>
		expect(await person.readScreen()).not.toContain(`Starting weight for ${exercise}`)
	);
}

/** A warm-up, a changed value, a tick taken back, an added set and a reload, leaving sets unticked. */
async function doPush(reload: () => Promise<unknown>) {
	await giveStartingWeight(BENCH, '60');
	expect(await person.readNamedField(weightOf(`${BENCH}, set 1`))).toBe('60');

	await tick(`${BENCH}, warm-up 1`);
	await person.retype(repsOf(`${BENCH}, set 1`), '9');
	await tick(`${BENCH}, set 1`);
	await tick(`${BENCH}, set 2`);
	// The tick comes off, and the row keeps its values.
	await tick(`${BENCH}, set 2`);
	expect(await person.readNamedField(repsOf(`${BENCH}, set 2`))).toBe('6');

	await person.tapButton(`Add set to ${BENCH}`);
	await person.retype(weightOf(`${BENCH}, set 4`), '55');

	await reload();

	expect(await person.readNamedField(weightOf(`${BENCH}, set 4`))).toBe('55');
	expect(await person.readNamedField(repsOf(`${BENCH}, set 1`))).toBe('9');
	await tick(`${BENCH}, set 4`);

	await person.tapButton('Finish workout');
	// The added row is one more, and three are ticked.
	await person.sees(`${PUSH_ROWS + 1 - 3} sets aren't ticked.`);
	await person.tapButton('Keep going');
	await person.tapButton('Finish workout');
	await person.tap('dialog[open] ::-p-aria([name="Finish workout"][role="button"])');
	await person.sees('Next workout');
}

const DONE_IN_PUSH = [
	{ exercise: BENCH, weightKg: 30, isWarmup: true },
	{ exercise: BENCH, weightKg: 60, fullReps: 9, isWarmup: false },
	{ exercise: BENCH, weightKg: 55, fullReps: 6, isWarmup: false }
];

test('a whole workout on one page reaches the server, without the sets that were not ticked', async () => {
	await switchToOnePage();
	expect((await person.readCurrentSetup()).setup.screens.workoutStyle).toBe('one-page');
	await startPush();

	await doPush(() => person.open('/workout'));

	await person.hasNothingWaiting();
	expect(await person.readSetsOnServer()).toMatchObject(DONE_IN_PUSH);
});

test('a workout on one page is done with no connection, and its sets are sent once', async () => {
	await switchToOnePage();
	await person.canWorkOffline();
	await person.open('/');
	server.connection.goDown();
	await person.closeApp();
	await person.reopenApp();
	await person.sees("There's no connection.");

	await person.open('/workouts');
	await person.sees('Switching screens needs a connection.');
	expect(await person.canPress('Switch to one set at a time')).toBe(false);
	await startPush();
	await doPush(() => person.open('/workout'));
	await person.sees('3 sets not sent yet');

	await person.waitForReopening(() => server.connection.comeBack());
	await person.hasNothingWaiting();

	const sets = await person.readSetsOnServer();
	expect(sets).toMatchObject(DONE_IN_PUSH);
	const sent = server.connection.requests
		.filter(({ method, path }) => method === 'POST' && path === '/api/v1/sets')
		.map(({ body }) => (JSON.parse(body) as { id: string }).id);
	expect(sent.sort()).toEqual(sets.map(({ id }) => id).sort());
});

test('Undo puts the earlier screen back, and a workout keeps the screen it started with', async () => {
	await switchToOnePage();
	await person.tapButton('Undo');
	await person.sees('Restored the setup you had before');
	expect((await person.readCurrentSetup()).setup.screens.workoutStyle).toBeUndefined();

	await person.open('/');
	await person.tapStart('Push');
	await switchToOnePage();
	await person.open('/workout');

	await person.sees('Starting weight');
	await person.sees('Set 1 of 3');
});

describe('on an iPhone Duo', () => {
	test('the page fits every position, and folding keeps what is typed and the focus', async () => {
		await switchToOnePage();
		await person.useDuo();
		await startPush();
		await giveStartingWeight(BENCH, '60');

		for (const position of ALL_DUO_POSITIONS) {
			await person.holdDuo(position);
			expect(await person.findLayoutProblems(), position).toEqual([]);
		}

		await person.holdDuo('closed');
		// A weight that's only half typed, on a row that isn't ticked.
		await person.retype(weightOf(`${BENCH}, set 2`), '62.');
		await person.markPage();
		for (const position of ['split', 'upright', 'leftHalf', 'rightHalf', 'closed'] as const) {
			await person.holdDuo(position);
			expect(await person.readFocusedField(), position).toMatchObject({
				name: 'decimal',
				value: '62.'
			});
		}
		expect(await person.isPageStillMarked()).toBe(true);
		await person.open('/workout');
		expect(await person.readNamedField(weightOf(`${BENCH}, set 2`))).toBe('62');

		// A panel fits too, and so does an added exercise with no history.
		await person.tapButton(`Options for ${PRESS}`);
		expect(await person.findLayoutProblems()).toEqual([]);
		await person.tapButton('Close');
	});
});

test('the page can be used with a keyboard, and keeps the focus', async () => {
	await switchToOnePage();
	await startPush();
	await tick(`${BENCH}, set 1`);
	await person.sees('Enter a weight from 0');
	await giveStartingWeight(BENCH, '60');

	await person.focusButton(`${BENCH}, set 1 done`);
	await person.pressKey('Space');
	expect(await person.readFocusedName()).toBe(`${BENCH}, set 1 done`);

	await person.focusButton(`Add set to ${BENCH}`);
	await person.pressKey('Enter');
	expect(await person.readFocusedName()).toBe(`Add set to ${BENCH}`);

	await person.focusButton(`Set type of ${BENCH}, set 4: Working`);
	await person.pressKey('Enter');
	await person.tap('dialog[open] li button::-p-text(Warm-up)');
	await person.sees('Finish workout');
	await person.tapButton(`Set type of ${BENCH}, warm-up 4: Warm-up`);
	await person.tapButton('Remove set');
	// The removed row had the focus, so it goes to the one before.
	await vi.waitFor(async () =>
		expect(await person.readFocusedName()).toBe(`Set type of ${BENCH}, set 3: Working`)
	);
});
