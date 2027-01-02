import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
import type { Setup, SetupExport } from '#lib/setup/index.ts';
import { ALL_DUO_POSITIONS, DUO_POSITIONS } from './duo.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// The current set, beside the list of the one-page screen on a wide screen.

const BENCH = 'Barbell Bench Press';
const PANE = '.current-set';
const DONE = `${PANE} button.done`;
const LIST = '.two-panes > .pane:last-child';
const BAR = '.workout-bar';
const FINISH = 'button.finish';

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

/** Puts a setup into effect whose Push day is on one page, with a note for the bench press. */
async function useOnePageSetup() {
	const setup: Setup = structuredClone(defaultSetup);
	setup.screens.workoutStyle = 'one-page';
	const [bench] = setup.programme.days.push.exercises;
	bench.note = 'Seat height 5';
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

/** Starts Push and gives the bench press a weight, so that its sets can be ticked. */
async function startPush() {
	await useOnePageSetup();
	await person.open('/');
	await person.tapButton('Start Push');
	await person.sees('Add exercise');
	await person.retype(`Starting weight for ${BENCH} (kg)`, '60');
	await person.tap(`section.exercise:has(input:focus) button[type="submit"]`);
	await vi.waitFor(async () =>
		expect(await person.readScreen()).not.toContain(`Starting weight for ${BENCH}`)
	);
}

const weightOf = (row: string) => `Weight in kg for ${BENCH}, ${row}`;
const repsOf = (row: string) => `Reps for ${BENCH}, ${row}`;
const tickOf = (row: string) => `button[aria-label="${BENCH}, ${row} done"]`;
const isTicked = async (row: string) =>
	(await person.readAttribute(tickOf(row), 'aria-pressed')) === 'true';
const paneStepper = (name: string) => `${PANE} button[aria-label="${name}"]`;
const paneNumbers = async () => [
	await person.readNamedField('Weight , kg'),
	await person.readNamedField('Reps')
];
const place = () => person.readText(`${PANE} .place`);
const isResting = () => person.isShown(`${BAR} .step`);

/** Rest and Finish are at the right of the list's header, and the list is the right half. */
async function expectSideBySide(width: number) {
	const [pane, list] = [await person.readBox(PANE), await person.readBox(LIST)];
	expect(pane).toMatchObject({ left: 0, right: width / 2, top: 0 });
	expect(list).toMatchObject({ left: width / 2, right: width });
	const [header, bar] = [await person.readBox('.top-bar'), await person.readBox(BAR)];
	expect(bar.top).toBeGreaterThanOrEqual(header.top);
	expect(bar.bottom).toBeLessThanOrEqual(header.bottom);
	expect(bar.right).toBeGreaterThan(width - 60);
}

test('on a computer the current set is the left half, and stays while the list scrolls', async () => {
	await startPush();
	await person.resize(1280, 800);

	await expectSideBySide(1280);
	const pane = await person.readBox(PANE);
	await person.scrollToEnd('foot');
	expect(await person.readBox(PANE)).toEqual(pane);
	expect(await person.isInView(DONE)).toBe(true);
	expect(await person.isInView(FINISH)).toBe(true);
});

test('below 1000px the current set is above the list, and from there beside it', async () => {
	await startPush();
	await person.tapButton('Start rest');
	expect(await person.findLayoutProblemsAtSize(999, 800)).toEqual([]);
	expect(await person.findLayoutProblemsAtSize(1000, 800)).toEqual([]);

	await person.resize(999, 800);
	const [pane, list] = [await person.readBox(PANE), await person.readBox(LIST)];
	expect(pane).toMatchObject({ left: 0, right: 999 });
	expect(list.top).toBeGreaterThanOrEqual(pane.bottom);
	// Rest and Finish are along the bottom, as on a phone.
	expect(await person.readBox(BAR)).toMatchObject({ left: 0, right: 999, bottom: 800 });

	await person.resize(1000, 800);
	await expectSideBySide(1000);
});

test('open on its side, the current set ends at the fold and Done is in view', async () => {
	await person.useDuo();
	await startPush();
	await person.holdDuo('split');
	await person.sees('Seat height 5');

	const { width, height } = DUO_POSITIONS.split;
	const [pane, list] = [await person.readBox(PANE), await person.readBox(LIST)];
	expect(pane).toMatchObject({ left: 0, right: width / 2, top: 0, bottom: height });
	expect(list).toMatchObject({ left: width / 2, right: width - 84 });
	expect(await person.isInView(DONE)).toBe(true);

	await person.scrollToEnd('foot');
	expect(await person.readBox(PANE)).toEqual(pane);
	expect(await person.readScrollTop()).toBe(0);
});

test('only a wide screen shows the current set, and every position fits', async () => {
	await person.useDuo();
	await startPush();
	await person.tapButton('Start rest');

	for (const position of ALL_DUO_POSITIONS) {
		await person.holdDuo(position);
		expect(await person.findLayoutProblems(), position).toEqual([]);
		const isShown = position === 'split';
		expect(await person.isShown(PANE), position).toBe(isShown);
		// Hidden from a keyboard and a screen reader too.
		expect(await person.isNamedButton('Done'), position).toBe(isShown);
		expect(await person.isShown('.side-column'), position).toBe(false);
	}
});

test('a phone does not show the current set', async () => {
	await startPush();

	expect(await person.isShown(PANE)).toBe(false);
	expect(await person.isNamedButton('Done')).toBe(false);
});

test('the current set and its row change together', async () => {
	await startPush();
	await person.resize(1280, 800);
	await vi.waitFor(async () => expect(await paneNumbers()).toEqual(['30', '8']));

	await person.tap(paneStepper('More weight'));
	await person.tap(paneStepper('Fewer reps'));
	expect(await person.readNamedField(weightOf('warm-up 1'))).toBe('32.5');
	expect(await person.readNamedField(repsOf('warm-up 1'))).toBe('7');

	await person.retype(weightOf('warm-up 1'), '100');
	await person.retype(repsOf('warm-up 1'), '3');
	expect(await paneNumbers()).toEqual(['100', '3']);
	expect(await person.readText(`${PANE} .load-picture p`)).toBe('25 + 15 each side');

	// The heaviest the barbell can be loaded to.
	await person.retype(weightOf('warm-up 1'), '1000');
	expect(await person.readAttribute(paneStepper('More weight'), 'aria-disabled')).toBe('true');
	expect(await person.readAttribute(paneStepper('Less weight'), 'aria-disabled')).toBe('false');
});

test('Done ticks the row, starts its rest and moves to the next set', async () => {
	await startPush();
	await person.resize(1280, 800);
	const announced = () => person.readText(`${PANE} [aria-live="polite"]`);
	await vi.waitFor(async () => expect(await place()).toBe('Warm-up, set 1 of 3'));

	await person.focusButton('Done');
	for (let warmup = 1; warmup <= 3; warmup++) await person.pressKey('Enter');
	expect(await isTicked('warm-up 3')).toBe(true);
	expect(await isResting()).toBe(false);
	expect(await place()).toBe('Working set, set 1 of 3');

	await person.pressKey('Enter');
	expect(await isTicked('set 1')).toBe(true);
	expect(await isResting()).toBe(true);
	expect(await person.readFocusedName()).toBe('Done');
	expect(await announced()).toMatch(/Working set, set 2 of 3\s*Barbell Bench Press/);

	await person.tap(tickOf('warm-up 2'));
	await vi.waitFor(async () => expect(await place()).toBe('Warm-up, set 2 of 3'));
	await person.tap(tickOf('warm-up 2'));
	await vi.waitFor(async () => expect(await place()).toBe('Working set, set 2 of 3'));
});

test('once every set is done the current set says so, and Finish is the one coral button', async () => {
	await startPush();
	await person.resize(1280, 800);
	// The others have no weight, so they can't be ticked until they're gone.
	for (const exercise of (await person.readExerciseNames()).slice(1)) {
		await person.tapButton(`Options for ${exercise}`);
		await person.tapButton('Remove exercise');
	}
	expect(await person.readMainButtons()).toEqual(['Done']);

	await person.focusButton('Done');
	for (let set = 0; set < 6; set++) await person.pressKey('Enter');

	await vi.waitFor(async () => expect(await person.readText(`${PANE} h2`)).toBe('All sets done'));
	expect(await person.isShown(DONE)).toBe(false);
	expect(await person.isShown(`${PANE} .steppers`)).toBe(false);
	expect(await person.readMainButtons()).toEqual(['Finish']);
	// Done had the focus and has gone.
	expect(await person.readFocused()).toMatchObject({ tag: 'h2' });
});

describe('folding part way through typing', () => {
	test('keeps the text, the field and the rest, without reloading', async () => {
		await person.useDuo();
		await startPush();
		await person.holdDuo('split');
		await person.tapButton('Start rest');
		await person.retype(weightOf('set 2'), '62.');
		await person.markPage();

		for (const position of [...ALL_DUO_POSITIONS, 'split' as const]) {
			await person.holdDuo(position);
			const isTyped = position === 'split' || position === 'upright';
			// A closed phone has a button in the field's place, which shows the same text.
			await vi.waitFor(async () =>
				expect(await person.readFocusedName(), position).toContain(weightOf('set 2'))
			);
			if (isTyped) {
				expect(await person.readNamedField(weightOf('set 2')), position).toBe('62.');
			}
			expect(await isResting(), position).toBe(true);
		}
		expect(await person.isPageStillMarked()).toBe(true);
	});

	test('keeps the focus in the weight when the page has no layout for a moment', async () => {
		await person.useDuo();
		await startPush();
		await person.holdDuo('split');
		await person.retype(weightOf('set 2'), '62.');
		await person.holdDuo('upright');

		// At this width, a page with no layout has a button in the field's place.
		await person.loseDuoLayoutForAMoment();
		// The whole name, because the button's has the weight after it.
		await vi.waitFor(async () => expect(await person.readFocusedName()).toBe(weightOf('set 2')));
		expect(await person.readNamedField(weightOf('set 2'))).toBe('62.');
	});
});
