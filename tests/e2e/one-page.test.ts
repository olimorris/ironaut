import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
import type { Setup, SetupExport } from '#lib/setup/index.ts';
import { ALL_DUO_POSITIONS } from './duo.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// A whole workout on the screen that shows every exercise and set on one page.

const BENCH = 'Barbell Bench Press';
const PRESS = 'Dumbbell Shoulder Press';
const MACHINE_PRESS = 'Machine Chest Press';
const CURL = 'Barbell Curl';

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

/** Puts a setup into effect, as someone would from a file. */
async function useSetup(setup: Setup) {
	const folder = mkdtempSync(join(tmpdir(), 'ironaut-e2e-files-'));
	const path = join(folder, 'setup.json');
	const file: SetupExport = { format: 'ironaut-export/1', setup, exercises: [] };
	writeFileSync(path, JSON.stringify(file));
	try {
		await person.importSetup(path);
		await person.acceptProposal();
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

async function startPush() {
	await person.open('/');
	await person.tapButton('Start Push');
	await person.sees('Add exercise');
}

/** Opens the exercise's options, then its equipment choices, and picks another. */
async function pickEquipment(exercise: string, inUse: string, picked: string) {
	await person.tapButton(`Options for ${exercise}`);
	await person.tapButton(`Equipment: ${inUse}`);
	await person.tap(`dialog[open] li button::-p-text(${picked})`);
}

const weightOf = (row: string) => `Weight in kg for ${row}`;
const repsOf = (row: string) => `Reps for ${row}`;
const tick = (row: string) => person.tapButton(`${row} done`);

// A phone taps a row's weight or reps, which opens a panel. Wider layouts type into a field there.
const weightButton = (row: string) => `button[aria-label^="${weightOf(row)}:"]`;
const repsButton = (row: string) => `button[aria-label^="${repsOf(row)}:"]`;
/** The names of the panel's fields. */
// Chrome puts a space before the comma, because the hidden unit has a box of its own.
const PANEL_WEIGHT = 'Weight , kg';
const PANEL_REPS = 'Reps';

/** What the row's button shows, which its name ends with. It's kept in step in every layout. */
async function readRow(button: string) {
	const name = await person.readAttribute(button, 'aria-label');
	return name?.split(': ').at(-1);
}

async function typeInPanel(button: string, field: string, text: string) {
	await person.tap(button);
	await person.retype(field, text);
	await person.tapButton('Close');
}

const typeWeight = (row: string, text: string) =>
	typeInPanel(weightButton(row), PANEL_WEIGHT, text);
const typeReps = (row: string, text: string) => typeInPanel(repsButton(row), PANEL_REPS, text);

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
	expect(await readRow(weightButton(`${BENCH}, set 1`))).toBe('60');

	await tick(`${BENCH}, warm-up 1`);
	await typeReps(`${BENCH}, set 1`, '9');
	await tick(`${BENCH}, set 1`);
	await tick(`${BENCH}, set 2`);
	// The tick comes off, and the row keeps its values.
	await tick(`${BENCH}, set 2`);
	expect(await readRow(repsButton(`${BENCH}, set 2`))).toBe('6');

	await person.tapButton(`Add set to ${BENCH}`);
	await typeWeight(`${BENCH}, set 4`, '55');

	await reload();

	expect(await readRow(weightButton(`${BENCH}, set 4`))).toBe('55');
	expect(await readRow(repsButton(`${BENCH}, set 1`))).toBe('9');
	await tick(`${BENCH}, set 4`);

	await person.tapButton('Finish workout');
	// The added row is one more, and three are ticked.
	await person.sees(`${PUSH_ROWS + 1 - 3} sets aren't ticked.`);
	await person.tapButton('Keep going');
	await person.finishEarly();
}

const DONE_IN_PUSH = [
	{ exercise: BENCH, weightKg: 30, isWarmup: true },
	{ exercise: BENCH, weightKg: 60, fullReps: 9, isWarmup: false },
	{ exercise: BENCH, weightKg: 55, fullReps: 6, isWarmup: false }
];

test('a new account that has changed nothing starts a workout on one page', async () => {
	await person.tapButton('Start Push');

	await person.sees('Add exercise');
	expect(await person.readCurrentSetup()).toMatchObject({ revision: 1, setup: defaultSetup });
});

test('the Workouts page switches to one set at a time and back, for the next workout', async () => {
	await person.open('/workouts');
	await person.sees('The whole workout on one page');
	await person.tapButton('Switch to one set at a time');
	await person.sees('Switched the workout screen');
	await person.open('/');
	await person.tapStart('Push');
	await person.sees('Set 1 of 3');
	// With no set logged, Push is still next.
	await person.finishEarly();

	await switchToOnePage();
	await startPush();
});

test('a whole workout on one page reaches the server, without the sets that were not ticked', async () => {
	await person.useOneSetScreen();
	await switchToOnePage();
	expect((await person.readCurrentSetup()).setup.screens.workoutStyle).toBe('one-page');
	await startPush();

	await doPush(() => person.open('/workout'));

	await person.hasNothingWaiting();
	expect(await person.readSetsOnServer()).toMatchObject(DONE_IN_PUSH);
});

test('a workout on one page is done with no connection, and its sets are sent once', async () => {
	await person.canWorkOffline();
	await person.open('/');
	await person.hasSavedSetup(1);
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
	await person.open('/workouts');
	await person.tapButton('Switch to one set at a time');
	await person.sees('Switched the workout screen');
	await person.tapButton('Undo');
	await person.sees('Restored the setup you had before');
	expect((await person.readCurrentSetup()).setup.screens.workoutStyle).toBeUndefined();

	await person.useOneSetScreen();
	await person.tapStart('Push');
	await switchToOnePage();
	await person.open('/workout');

	await person.sees('Starting weight');
	await person.sees('Set 1 of 3');
});

describe('on an iPhone Duo', () => {
	test('the page fits every position, and folding keeps what is typed and the focus', async () => {
		await person.useDuo();
		await startPush();
		await giveStartingWeight(BENCH, '60');

		for (const position of ALL_DUO_POSITIONS) {
			await person.holdDuo(position);
			expect(await person.findLayoutProblems(), position).toEqual([]);
		}

		await person.holdDuo('closed');
		await person.tap(weightButton(`${BENCH}, set 2`));
		// A weight that's only half typed.
		await person.retype(PANEL_WEIGHT, '62.');
		await person.markPage();
		for (const position of ALL_DUO_POSITIONS) {
			await person.holdDuo(position);
			expect(await person.readFocusedField(), position).toMatchObject({
				name: 'decimal',
				value: '62.'
			});
			expect(await person.findLayoutProblems(), position).toEqual([]);
		}
		// Open, the field in the row takes the focus back, because the button that had it has gone.
		await person.holdDuo('split');
		await person.tapButton('Close');
		await vi.waitFor(async () =>
			expect(await person.readFocusedName()).toBe(weightOf(`${BENCH}, set 2`))
		);

		// Folding shut while typing in a row keeps what's typed.
		await person.retype(weightOf(`${BENCH}, set 3`), '57.5');
		await person.holdDuo('closed');
		expect(await readRow(weightButton(`${BENCH}, set 3`))).toBe('57.5');
		expect(await person.isPageStillMarked()).toBe(true);
		await person.open('/workout');
		expect(await readRow(weightButton(`${BENCH}, set 2`))).toBe('62');
		expect(await readRow(weightButton(`${BENCH}, set 3`))).toBe('57.5');

		// A panel fits too.
		await person.tapButton(`Options for ${PRESS}`);
		expect(await person.findLayoutProblems()).toEqual([]);
		await person.tapButton('Close');
	});

	test('changed exercises and equipment are kept through folding and a reload, and fit', async () => {
		await person.useDuo();
		await startPush();
		await giveStartingWeight(BENCH, '60');
		await tick(`${BENCH}, set 1`);

		// This equipment has no history, so it needs a starting weight of its own.
		await pickEquipment(BENCH, 'Barbell', 'Cable machine');
		await person.sees('On Barbell');
		await giveStartingWeight(BENCH, '40');

		await person.tapButton(`Options for ${PRESS}`);
		await person.swapExercise(MACHINE_PRESS);
		await vi.waitFor(async () =>
			expect(await person.readFocusedName()).toBe(`Options for ${MACHINE_PRESS}`)
		);
		await person.tapButton('Add exercise');
		await person.pickExercise(CURL);
		await person.tapButton('Options for Triceps Pushdown');
		await person.tapButton('Remove exercise');

		const expectChangesKept = async () => {
			await vi.waitFor(async () =>
				expect(await person.readExerciseNames()).toEqual([
					BENCH,
					MACHINE_PRESS,
					'Incline Dumbbell Bench Press',
					'Dumbbell Lateral Raise',
					CURL
				])
			);
			await person.tapButton(`Options for ${BENCH}`);
			expect(await person.canPress('Equipment: Cable machine')).toBe(true);
			await person.tapButton('Close');
			expect(await readRow(weightButton(`${BENCH}, set 1`))).toBe('60');
			expect(await readRow(weightButton(`${BENCH}, set 2`))).toBe('40');
		};
		await person.markPage();
		for (const position of ALL_DUO_POSITIONS) {
			await person.holdDuo(position);
			// The added and swapped-in exercises still ask for a starting weight, which has to fit too.
			expect(await person.findLayoutProblems(), position).toEqual([]);
			await expectChangesKept();
		}
		expect(await person.isPageStillMarked()).toBe(true);
		await person.holdDuo('closed');
		await person.open('/workout');
		await expectChangesKept();

		await tick(`${BENCH}, set 2`);
		for (const [exercise, weight] of [
			[MACHINE_PRESS, '35'],
			[CURL, '25']
		]) {
			await giveStartingWeight(exercise, weight);
			await tick(`${exercise}, set 1`);
		}
		// The changes are offered to the setup from the Finish screen.
		await person.confirmFinish();
		await person.sees('Push done');
		for (const position of ALL_DUO_POSITIONS) {
			await person.holdDuo(position);
			expect(await person.findLayoutProblems(), `${position}, finished`).toEqual([]);
		}
		await person.holdDuo('closed');
		await person.tapLink('Update Push');
		await person.sees('Update Push?');
		for (const position of ALL_DUO_POSITIONS) {
			await person.holdDuo(position);
			expect(await person.findLayoutProblems(), position).toEqual([]);
		}
		await person.holdDuo('closed');
		await person.tapButton("Don't update");
		await person.sees('Next workout');
		await person.hasNothingWaiting();
		expect(await person.readSetsOnServer()).toMatchObject([
			{ exercise: BENCH, weightKg: 60 },
			{ exercise: BENCH, weightKg: 40 },
			{ exercise: MACHINE_PRESS, weightKg: 35 },
			{ exercise: CURL, weightKg: 25 }
		]);
	});
});

test.each([
	{ device: 'a phone', width: 390, height: 844 },
	{ device: 'a desktop', width: 1280, height: 800 }
])('the page and its panels fit $device', async ({ width, height }) => {
	await startPush();
	await giveStartingWeight(BENCH, '60');
	await tick(`${BENCH}, set 1`);
	await tick(`${PRESS}, set 1`);
	await person.sees('Enter a weight from 0');
	expect(await person.findLayoutProblemsAtSize(width, height)).toEqual([]);

	for (const panelButton of [
		`Set type of ${BENCH}, set 2: Working`,
		// At desktop size the row has a field instead, so the panel is opened on a phone and resized.
		`Reps for ${BENCH}, set 2: 6`,
		`Options for ${BENCH}`,
		'Workout options',
		'Finish workout'
	]) {
		await person.tapButton(panelButton);
		expect(await person.findLayoutProblemsAtSize(width, height), panelButton).toEqual([]);
		await person.tapButton('Close');
	}

	await person.tapButton(`Options for ${BENCH}`);
	await person.tapButton('Equipment: Barbell');
	expect(await person.findLayoutProblemsAtSize(width, height), 'equipment choices').toEqual([]);
});

test("an exercise shows its note, and its target's flag message", async () => {
	const setup: Setup = structuredClone(defaultSetup);
	setup.screens.workoutStyle = 'one-page';
	setup.programme.rotation = ['push'];
	const [bench] = setup.programme.days.push.exercises;
	setup.programme.days = {
		push: { name: 'Push', exercises: [{ ...bench, sets: 1, note: 'Seat height 5' }] }
	};
	await useSetup(setup);
	const flagMessage = `You reached the top of the rep range on ${BENCH}. Move up to 62.5 kg.`;

	await startPush();
	await person.sees('Seat height 5');
	expect(await person.readScreen()).not.toContain(flagMessage);
	await giveStartingWeight(BENCH, '60');
	await typeReps(`${BENCH}, set 1`, '10');
	await tick(`${BENCH}, set 1`);
	await person.finishEarly();
	await person.hasNothingWaiting();

	await startPush();
	await person.sees(flagMessage);
	await person.sees('Aim for 62.5 kg × 6. You got 60 kg × 10 last time.');
	await tick(`${BENCH}, set 1`);
	expect(await person.readScreen()).toContain(flagMessage);
});

test('a barbell exercise shows its next load, offline too', async () => {
	await person.canWorkOffline();
	await startPush();
	await giveStartingWeight(BENCH, '60');
	// The bench press is the only barbell exercise on the Push day.
	const captions = () => person.readTexts('section.exercise .load p');
	const sees = (caption: string) =>
		vi.waitFor(async () => expect(await captions()).toEqual([caption]));
	await sees('5 each side');

	await typeWeight(`${BENCH}, warm-up 1`, '100');
	await sees('25 + 15 each side');
	await tick(`${BENCH}, warm-up 1`);
	const secondWarmup = await captions();
	expect(secondWarmup).not.toEqual(['25 + 15 each side']);
	await tick(`${BENCH}, warm-up 1`);
	await sees('25 + 15 each side');

	server.connection.goDown();
	await person.closeApp();
	await person.reopenApp();
	await person.open('/workout');
	await sees('25 + 15 each side');
	await tick(`${BENCH}, warm-up 1`);
	await vi.waitFor(async () => expect(await captions()).toEqual(secondWarmup));
});

test('the current row moves on when a set is ticked', async () => {
	await startPush();
	await giveStartingWeight(BENCH, '60');
	const currentTick = () =>
		person.readAttribute('li[aria-current="step"] button[aria-pressed]', 'aria-label');

	expect(await currentTick()).toBe(`${BENCH}, warm-up 1 done`);
	await tick(`${BENCH}, warm-up 1`);

	await vi.waitFor(async () => expect(await currentTick()).toBe(`${BENCH}, warm-up 2 done`));
});

test('the page can be used with a keyboard, and keeps the focus', async () => {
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
	await person.sees('Add exercise');
	await person.tapButton(`Set type of ${BENCH}, warm-up 4: Warm-up`);
	await person.tapButton('Remove set');
	// The removed row had the focus, so it goes to the one before.
	await vi.waitFor(async () =>
		expect(await person.readFocusedName()).toBe(`Set type of ${BENCH}, set 3: Working`)
	);
});

test('a phone changes weight and reps in a panel, by stepping or typing, and saves the set', async () => {
	await startPush();
	await giveStartingWeight(BENCH, '60');
	await vi.waitFor(async () =>
		expect(await person.readFocusedName()).toContain(weightOf(`${BENCH}, warm-up 1`))
	);

	const row = `${BENCH}, set 1`;
	for (const button of [weightButton(row), repsButton(row)]) {
		const { width, height } = await person.readSize(button);
		expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
	}
	await person.tap(weightButton(row));
	expect(await person.readPanel()).toContain('No last result');
	expect(await person.isTyping()).toBe(false);

	await person.tapButton('More weight');
	expect(await readRow(weightButton(row))).toBe('62.5');
	await person.tapButton('Less weight');
	await person.tapButton('Less weight');
	expect(await readRow(weightButton(row))).toBe('57.5');
	await person.tapButton('More reps');
	await person.tapButton('More reps');
	await person.tapButton('Fewer reps');
	expect(await readRow(repsButton(row))).toBe('7');
	// The equipment doesn't have this weight.
	await person.retype(PANEL_WEIGHT, '61');

	await person.tapButton('Close');
	await vi.waitFor(async () => expect(await person.readFocusedName()).toBe(`${weightOf(row)}: 61`));
	await person.open('/workout');
	expect(await readRow(weightButton(row))).toBe('61');
	expect(await readRow(repsButton(row))).toBe('7');
	expect(await person.readAttribute(`button[aria-label="${row} done"]`, 'aria-pressed')).toBe(
		'false'
	);

	await person.tap(repsButton(row));
	await person.tapButton('Done, save set');
	await vi.waitFor(async () => expect(await person.readPanel()).toBeNull());
	expect(await person.readFocusedName()).toBe(`${repsOf(row)}: 7`);
	await person.hasNothingWaiting();
	expect(await person.readSetsOnServer()).toMatchObject([{ weightKg: 61, fullReps: 7 }]);

	// It's ticked, so its numbers open nothing.
	await person.tap(repsButton(row));
	expect(await person.readPanel()).toBeNull();
});

test('a set that cannot be saved keeps the panel open, and says why in it', async () => {
	await startPush();
	await giveStartingWeight(BENCH, '60');

	await person.tap(repsButton(`${BENCH}, set 1`));
	await person.retype(PANEL_REPS, '');
	await person.tapButton('Done, save set');

	await vi.waitFor(async () =>
		expect(await person.readPanel()).toContain('Enter your reps as a whole number')
	);
	expect(
		await person.readAttribute(`button[aria-label="${BENCH}, set 1 done"]`, 'aria-pressed')
	).toBe('false');
});

test('a computer types weight and reps into the row, and opens no panel', async () => {
	await startPush();
	await giveStartingWeight(BENCH, '60');
	await person.useDesktop();
	await person.open('/workout');

	const row = `${BENCH}, set 1`;
	await person.retype(weightOf(row), '62.5');
	await person.retype(repsOf(row), '9');
	expect(await person.readPanel()).toBeNull();

	await person.open('/workout');
	expect(await person.readNamedField(weightOf(row))).toBe('62.5');
	expect(await person.readNamedField(repsOf(row))).toBe('9');
});
