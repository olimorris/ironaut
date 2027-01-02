import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { fiveByFiveExampleSetup } from '#lib/setup/built-in/five-by-five.ts';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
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
	await person.useOneSetScreen();
	await person.useDuo();
	await person.open('/');
});

afterAll(async () => {
	await person?.close();
	await server?.stop();
	rmSync(filesFolder, { recursive: true, force: true });
});

/** Puts a built-in setup into effect, as someone would from a file. */
async function useSetup(setup: Setup, exercises: SetupExport['exercises'] = []) {
	const path = join(filesFolder, 'setup.json');
	const screens = { ...setup.screens, workoutStyle: 'one-set' as const };
	const file: SetupExport = {
		format: 'ironaut-export/1',
		setup: { ...setup, screens },
		exercises
	};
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

// Visually hidden text is absolutely positioned. Nothing on this screen leaves any without a
// positioned element around it, so the test adds some, as a new component might. It needs the default
// setup, whose Push workout makes a pane longer than the screen.
test('open on its side, hidden text far down a pane does not make the page scroll', async () => {
	await person.holdDuo('closed');
	await person.startWorkout('Push', '40');
	await person.holdDuo('split');
	await person.addHiddenTextAtFootOfPanes();

	await person.scrollToEnd('foot');

	expect(await person.readScrollTop()).toBe(0);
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

// On the one-page screen a set's weight and reps are each a field and a button, and folding swaps which
// of the two shows.
test('folding the phone on the one-page screen moves the focus between a field and its button', async () => {
	const weight = 'Weight in kg for Barbell Squat, set 1';
	const reps = 'Reps for Barbell Squat, set 1';
	const numbers = [
		{ label: weight, typed: '42.' },
		{ label: reps, typed: '7' }
	];
	await person.holdDuo('closed');
	await person.open('/workouts');
	await person.tapButton('Switch to the whole workout on one page');
	await person.sees('Switched the workout screen');
	await person.open('/');
	await person.tapButton('Start Workout B');
	await person.sees('Add exercise');

	for (const { label, typed } of numbers) {
		await person.holdDuo('split');
		// Typing over what's there needs it selected, which a tap doesn't do.
		await person.retype(label, typed);

		await person.holdDuo('closed');
		await expect
			.poll(() => person.readFocused(), { message: label })
			.toEqual({ tag: 'button', label: `${label}: ${typed}` });

		await person.holdDuo('split');
		await expect
			.poll(() => person.readFocused(), { message: label })
			.toEqual({ tag: 'input', label });
		expect(await person.readFocusedField()).toMatchObject({ value: typed });
	}

	// Focus that's elsewhere on the page stays there.
	const badge = 'button[aria-label^="Set type of Barbell Squat, set 1"]';
	await person.focusAtFoot(badge);
	const focused = await person.readFocused();
	for (const position of ALL_DUO_POSITIONS) {
		await person.holdDuo(position);
		await person.waitForTwoFrames();
		expect(await person.readFocused(), position).toEqual(focused);
	}

	await person.holdDuo('closed');
	await person.finishEarly();
	await person.open('/workouts');
	await person.tapButton('Switch to one set at a time');
	await person.sees('Switched the workout screen');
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

test('the workout editors fit every position, and folding keeps what is being edited', async () => {
	await person.holdDuo('closed');
	await person.open('/workouts');
	await person.tap('main a::-p-text(Change order)');
	await person.sees('Workouts come round');
	for (const position of ALL_DUO_POSITIONS) {
		await person.holdDuo(position);
		expect(await person.findLayoutProblems(), `${position}, order`).toEqual([]);
	}

	await person.holdDuo('closed');
	await person.tap('main a[aria-label="Back to Workouts"]');
	await person.tap('ul.workouts li button');
	await person.tap('dialog[open] a::-p-text(Edit)');
	await person.sees('Edit workout');
	await person.retype('Name', 'Heavy day');
	// A number that's only half typed.
	await person.retype('Sets of Barbell Squat', '1');
	await person.markPage();

	for (const position of ALL_DUO_POSITIONS) {
		await person.holdDuo(position);
		expect(await person.readFocusedField()).toMatchObject({ name: 'numeric', value: '1' });
		expect(await person.readNamedField('Name'), position).toBe('Heavy day');
	}
	await person.typeMore('2');
	expect(await person.readNamedField('Sets of Barbell Squat')).toBe('12');
	for (const position of ALL_DUO_POSITIONS) {
		await person.holdDuo(position);
		expect(await person.findLayoutProblems(), `${position}, editor`).toEqual([]);
	}

	await person.holdDuo('closed');
	await person.tapButton('Add exercise');
	await person.typeInto('dialog[open] input[type="search"]', 'curl');
	for (const position of ALL_DUO_POSITIONS) {
		await person.holdDuo(position);
		expect(await person.readFocusedField(), position).toMatchObject({ value: 'curl' });
		expect(await person.findLayoutProblems(), `${position}, picker`).toEqual([]);
	}
	expect(await person.isPageStillMarked()).toBe(true);

	// Leave nothing unsaved behind, or the next test couldn't open a page.
	await person.holdDuo('closed');
	await person.tapButton('Close');
	await person.answerQuestions(false, () => person.goBack());
	await person.sees('Next workout');
});

test('notes, rest times and supersets fit every position, and folding keeps what is typed', async () => {
	await person.holdDuo('closed');
	await person.open('/workouts');
	await person.tap('ul.workouts li button::-p-text(Workout A)');
	await person.tap('dialog[open] a::-p-text(Edit)');
	await person.sees('Edit workout');
	await person.tapButton('Note, rest and superset: Barbell Squat');
	await person.retype('Rest in seconds: Barbell Squat', '90');
	await person.tapButton('Superset with next: Barbell Squat');
	await person.retype('Note for Barbell Squat', 'Rack height');
	await person.markPage();

	for (const position of ALL_DUO_POSITIONS) {
		await person.holdDuo(position);
		expect(await person.readFocusedField(), position).toMatchObject({ value: 'Rack height' });
		expect(await person.readNamedField('Rest in seconds: Barbell Squat'), position).toBe('90');
	}
	await person.typeMore(' 7');
	expect(await person.readNamedField('Note for Barbell Squat')).toBe('Rack height 7');
	for (const position of ALL_DUO_POSITIONS) {
		await person.holdDuo(position);
		expect(await person.findLayoutProblems(), `${position}, editor`).toEqual([]);
	}
	expect(await person.isPageStillMarked()).toBe(true);

	await person.holdDuo('closed');
	await person.tapButton('Save');
	await person.sees('Saved Workout A');
	await person.tap('ul.workouts li button::-p-text(Workout A)');
	await person.sees('Note: Rack height 7');
	for (const position of ALL_DUO_POSITIONS) {
		await person.holdDuo(position);
		await person.sees('Superset with Barbell');
		expect(await person.findLayoutProblems(), `${position}, preview`).toEqual([]);
	}
	await person.holdDuo('closed');
	await person.tapButton('Close');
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

test('Today fits every position, and folding keeps the chosen workout', async () => {
	const { days } = defaultSetup.programme;
	const names = ['Arms', 'Shoulders', 'Conditioning', 'Back', 'Chest', 'Grip'];
	const longName = 'Posteriorchainandaccessories for the second heavy day';
	const more = Object.fromEntries(
		names.map((name, index) => [`day${index}`, { ...days.push, name }])
	);
	const exercise = {
		id: 'custom-0123456789abcdef',
		name: 'Paused close-grip board press with chains and a very long name',
		equipment: 'barbell' as const,
		mainMuscles: ['chest' as const],
		secondaryMuscles: []
	};
	const [first, ...rest] = days.push.exercises;
	const long = { name: longName, exercises: [{ ...first, exercise: exercise.id }, ...rest] };
	await useSetup(
		{
			...defaultSetup,
			programme: {
				days: { ...days, ...more, long },
				rotation: ['push', 'pull', 'legs']
			}
		},
		[exercise]
	);
	// A set gives the long-named exercise a target, so that it has a load to show.
	await person.open('/');
	await person.tapButton(longName);
	await person.tapStart(longName);
	await person.logSet(90, 5);
	await person.finishEarly();
	await person.open('/');
	await person.tapButton(longName);
	await person.markPage();

	for (const position of ALL_DUO_POSITIONS) {
		await person.holdDuo(position);
		expect(await person.readText('main h1'), position).toBe(longName);
		expect(await person.findLayoutProblems(), position).toEqual([]);
		expect(await person.readText('main .hero .load-picture p'), position).toBe(
			`${exercise.name} first, 25 + 10 each side`
		);
	}
	expect(await person.isPageStillMarked()).toBe(true);
	await person.holdDuo('closed');
});

/** Open on its side, everything on Today is on one side of the fold or the other. */
async function expectTwoColumns() {
	const fold = 951 / 2;
	const hero = await person.readBox('main .hero');
	const side = await person.readBox('main .side');
	expect(hero.right).toBeLessThanOrEqual(fold);
	expect((await person.readBox('main .main')).left).toBeLessThan(fold);
	expect(side.left).toBeGreaterThanOrEqual(fold);
	expect(side.top).toBe(hero.top);
	expect(await person.readScreen()).toContain('Last week');
	expect(await person.readScreen()).toContain('Recent workouts');
	expect(await person.findAcrossFold()).toEqual([]);
}

test('open on its side, Today has two columns that meet at the fold, also offline', async () => {
	await person.holdDuo('split');
	await person.open('/');
	await expectTwoColumns();

	await person.canWorkOffline();
	server.connection.goDown();
	await person.open('/');
	await person.sees("There's no connection.");
	await expectTwoColumns();

	server.connection.comeBack();
	await person.holdDuo('closed');
	expect(await person.readScreen()).not.toMatch(/Last week|Recent workouts/);
});
