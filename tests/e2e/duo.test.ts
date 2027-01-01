import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { fiveByFiveExampleSetup } from '#lib/setup/built-in/five-by-five.ts';
import { heavyDutyExampleSetup } from '#lib/setup/built-in/heavy-duty.ts';
import type { Setup, SetupExport } from '#lib/setup/index.ts';
import { ALL_DUO_POSITIONS } from './duo.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// Every screen has to fit Apple's folding iPhone Duo, and folding it mustn't lose anything typed.

const WEIGHT_FIELD = '.workout-screen input[inputmode="decimal"]';
const REPS_FIELD = '.workout-screen input[inputmode="numeric"]';

let server: Server;
let person: Person;
let filesFolder: string;

beforeAll(async () => {
	filesFolder = mkdtempSync(join(tmpdir(), 'ironaut-e2e-files-'));
	server = await startServer();
	person = await Person.signUp(server, {
		username: 'Ann',
		email: 'ann@example.org',
		password: 'correct horse battery'
	});
	await person.useDuo();
	await person.open('/');
});

afterAll(async () => {
	await person?.close();
	await server?.stop();
	rmSync(filesFolder, { recursive: true, force: true });
});

/** Puts a built-in setup into effect, as someone would from a file. */
async function useSetup(setup: Setup) {
	const path = join(filesFolder, 'setup.json');
	const file: SetupExport = { format: 'ironaut-export/1', setup, exercises: [] };
	writeFileSync(path, JSON.stringify(file));
	await person.holdDuo('closed');
	await person.importSetup(path);
	await person.acceptProposal();
}

// This needs the default setup, so it comes before the tests that change it. In its Push workout, Reps
// is far down the page. Once the phone is open, a pane scrolls instead of the page and starts at the
// top, so Reps is off the screen until the layout script scrolls to it.
test('unfolding with the keyboard up gives split, with the field still filled and in view', async () => {
	await person.holdDuo('closed');
	await person.startWorkout('Push', '40');
	// The keyboard comes up once the field is tapped, and typing goes on with it there.
	await person.typeInto(REPS_FIELD, '1');
	await person.holdDuoWithKeyboard('closed', 380);
	await person.typeMore('2');
	await person.markPage();

	await person.holdDuoWithKeyboard('split', 340);

	await expect
		.poll(() => person.readFocusedField())
		.toMatchObject({ name: 'numeric', value: '12', isInView: true });
	expect(await person.isPageStillMarked()).toBe(true);
	await person.holdDuo('closed');
	await person.finishEarly();
});

describe.each([
	{ name: 'the default setup', setup: null, day: 'Push' },
	{ name: 'Heavy Duty', setup: heavyDutyExampleSetup, day: 'Push' },
	{ name: '5x5', setup: fiveByFiveExampleSetup, day: 'Workout A' }
])('the workout screen with $name', ({ setup, day }) => {
	beforeAll(async () => {
		if (setup) await useSetup(setup);
		await person.holdDuo('closed');
		await person.startWorkout(day, '40');
	});

	afterAll(async () => {
		await person.holdDuo('closed');
		await person.finishEarly();
	});

	test.each(ALL_DUO_POSITIONS)(
		'fits %s, and a set can be saved, undone, swapped and finished early',
		async (position) => {
			await person.holdDuo(position);
			expect(await person.findLayoutProblems()).toEqual([]);

			await person.logSet(40, 5);
			await person.tapButton('Undo last set');

			await person.tapButton('Swap exercise');
			await person.sees('For this workout only.');
			expect(await person.findLayoutProblems()).toEqual([]);
			await person.tapButton('Close');

			await person.tapButton('Finish workout');
			await person.sees('Finish this workout?');
			expect(await person.findLayoutProblems()).toEqual([]);
			await person.tapButton('Keep going');
		}
	);
});

test('folding the phone mid-set keeps what is typed and the focus, without reloading', async () => {
	await person.holdDuo('closed');
	await person.startWorkout('Workout A', '40');
	const suggestedReps = Number(await person.readReps());
	await person.tapButton('More reps');
	const changedReps = suggestedReps + 1;
	expect(await person.readReps()).toBe(String(changedReps));
	// A weight that's only half typed.
	await person.typeInto(WEIGHT_FIELD, '42.');
	await person.markPage();

	for (const position of ['split', 'upright', 'leftHalf', 'rightHalf', 'closed'] as const) {
		await person.holdDuo(position);
		expect(await person.readFocusedField()).toMatchObject({ name: 'decimal', value: '42.' });
		expect(await person.readReps(), position).toBe(String(changedReps));
		expect(await person.readScreen()).toContain('Workout A · Set 1 of 5');
	}

	expect(await person.isPageStillMarked()).toBe(true);
	expect(await person.saveSet()).toMatchObject({ weightKg: 42, fullReps: changedReps });
	await person.finishEarly();
});

test('Workouts and its preview fit every position', async () => {
	await person.holdDuo('closed');
	await person.open('/workouts');
	await person.sees('Next workout');

	for (const position of ALL_DUO_POSITIONS) {
		await person.holdDuo(position);
		expect(await person.findLayoutProblems(), position).toEqual([]);
		await person.tap('ul.workouts li button');
		await person.sees('sets of');
		expect(await person.findLayoutProblems(), `${position}, preview`).toEqual([]);
		await person.tapButton('Close');
	}
});

test('a message at the foot of the screen leaves every control in reach', async () => {
	await person.holdDuo('closed');
	await person.open('/exercises');
	await person.tapButton('Add exercise');
	// Last in the list, so its button is at the foot of the page, where the message is.
	await person.typeInto('dialog[open] input[name="name"]', 'Zercher carry');
	await person.tap('dialog[open] input[name="equipment"]');
	await person.tap('dialog[open] input[name="mainMuscles"]');
	await person.tap('dialog[open] button[type="submit"]');
	await person.sees('Added Zercher carry.');

	for (const position of ALL_DUO_POSITIONS) {
		await person.holdDuo(position);
		expect(await person.findLayoutProblems(), position).toEqual([]);
	}
});

test('open on its side, the panes leave room for a message above them', async () => {
	await person.holdDuo('split');
	await person.open('/setups');

	await person.loseConnection(server);

	expect(await person.isUncovered("There's no connection.")).toBe(true);
	expect(await person.findLayoutProblems()).toEqual([]);
	server.connection.comeBack();
});
