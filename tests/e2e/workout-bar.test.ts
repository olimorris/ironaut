import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ALL_DUO_POSITIONS, DUO_POSITIONS } from './duo.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// The top bar and the workout bar on the screen with the whole workout on one page.

const BENCH = 'Barbell Bench Press';
const PRESS = 'Dumbbell Shoulder Press';

/** What a phone taps for a set's reps, and what a wider layout types into. */
const repsButton = (set: number) => `button[aria-label^="Reps for ${BENCH}, set ${set}:"]`;
const repsField = (set: number) => `input[aria-label="Reps for ${BENCH}, set ${set}"]`;

const BAR = '.workout-bar';
const TOP_BAR = '.top-bar';
const FINISH = 'button.finish';
const NAVIGATION = ['.bottom-bar', '.side-column', '.sidebar'];
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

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
	await person.sees('Add exercise');
	await enterStartingWeight(BENCH, '60');
}

async function enterStartingWeight(exercise: string, weight: string) {
	await person.retype(`Starting weight for ${exercise} (kg)`, weight);
	await person.tap(`section.exercise:has(input:focus) button[type="submit"]`);
	await vi.waitFor(async () =>
		expect(await person.readScreen()).not.toContain(`Starting weight for ${exercise}`)
	);
}

const tick = (row: string) => person.tapButton(`${row} done`);

const shownNavigation = async () => {
	const shown = await Promise.all(NAVIGATION.map((selector) => person.isShown(selector)));
	return NAVIGATION.filter((_, index) => shown[index]);
};

const expectBarsInView = async (where: string) => {
	for (const end of ['top', 'foot'] as const) {
		await person.scrollToEnd(end);
		expect(await person.isInView(TOP_BAR), `${where}, ${end}`).toBe(true);
		expect(await person.isInView(FINISH), `${where}, ${end}`).toBe(true);
	}
};

const isFinishFilled = async () =>
	(await person.readAttribute(FINISH, 'class'))!.split(' ').includes('filled');

const topBarText = () => person.readText(`${TOP_BAR} p`);

test('the workout bar takes the navigation’s place until the workout is finished', async () => {
	// The one-set screen and an empty workout page keep the navigation.
	await person.open('/workout');
	await person.sees('No workout in progress');
	expect(await shownNavigation()).toEqual(['.bottom-bar']);
	await person.startWorkout('Push', '40');
	expect(await shownNavigation()).toEqual(['.bottom-bar']);
	expect(await person.isShown(BAR)).toBe(false);
	await person.finishEarly();

	await switchToOnePage();
	await person.open('/');
	await person.tapButton('Start Push');
	await person.sees('Add exercise');

	expect(await shownNavigation()).toEqual([]);
	// Along the bottom, across the whole screen.
	expect(await person.readBox(BAR)).toMatchObject({ left: 0, right: 390, bottom: 844 });
	await expectBarsInView('a phone');

	await person.resize(DESKTOP.width, DESKTOP.height);
	expect(await shownNavigation()).toEqual([]);
	const [bar, topBar] = [await person.readBox(BAR), await person.readBox(TOP_BAR)];
	// At the right of the top bar.
	expect(bar.top).toBeGreaterThanOrEqual(topBar.top);
	expect(bar.bottom).toBeLessThanOrEqual(topBar.bottom);
	expect(bar.left).toBeGreaterThan(DESKTOP.width / 2);
	await expectBarsInView('a desktop');

	await person.resize(PHONE.width, PHONE.height);
	await person.finishEarly();
	expect(await shownNavigation()).toEqual(['.bottom-bar']);
});

test('the rest control and Finish change with the workout', async () => {
	await switchToOnePage();
	await startPush();
	const readRest = () => person.readText(`${BAR} .control`);

	expect(await readRest()).toMatch(/2:00\s*Start rest/);
	expect(await person.isShown(`${BAR} .step`)).toBe(false);
	expect(await isFinishFilled()).toBe(false);

	await person.tapButton('Start rest');
	await vi.waitFor(async () => expect(await readRest()).toMatch(/[12]:\d\d\s*Tap to skip/));
	expect(await person.isShown(`${BAR} .step`)).toBe(true);
	await person.tapButton('Skip rest');
	expect(await person.isShown(`${BAR} .step`)).toBe(false);

	await person.tapButton('Start rest');
	for (let press = 0; press < 8; press++) await person.tapButton('15 seconds less');
	await vi.waitFor(async () => expect((await readRest())?.trim()).toBe('Rest over'));
	expect(await person.isShown(`${BAR} .step`)).toBe(false);
	await person.tapButton('Dismiss rest over');
	expect(await readRest()).toMatch(/Start rest/);

	// Every control in both bars is big enough to tap.
	await person.tapButton('Start rest');
	const sizes = await Promise.all(
		[
			`${TOP_BAR} a`,
			`${TOP_BAR} [aria-label="Undo last set"]`,
			`${TOP_BAR} [aria-label="Workout options"]`,
			`${BAR} [aria-label="15 seconds less"]`,
			`${BAR} .control`,
			`${BAR} [aria-label="15 seconds more"]`,
			FINISH
		].map((selector) => person.readBox(selector))
	);
	for (const { width, height } of sizes) {
		expect(width).toBeGreaterThanOrEqual(44);
		expect(height).toBeGreaterThanOrEqual(44);
	}
});

test('a screen reader can find the countdown, and isn’t told of each change', async () => {
	await switchToOnePage();
	await startPush();
	const readTimer = () => person.readText(`${BAR} [role="timer"]`);

	await person.focusAtFoot(`${BAR} .control`);
	expect(await person.readFocusedForScreenReader()).toMatchObject({
		name: 'Start rest',
		description: '2:00'
	});

	await person.tapButton('Start rest');
	await person.focusAtFoot(`${BAR} .control`);
	// Through two ticks of the countdown.
	for (let change = 0; change < 2; change++) {
		const before = await readTimer();
		expect(before).toMatch(/^[12]:\d\d$/);
		expect(await person.readFocusedForScreenReader()).toEqual({
			name: 'Skip rest',
			description: ''
		});
		await vi.waitFor(async () => expect(await readTimer()).not.toBe(before), { timeout: 5_000 });
	}
	expect(await person.readFocusedForScreenReader()).toEqual({ name: 'Skip rest', description: '' });
});

test('Finish is coral only while every set is ticked', async () => {
	await switchToOnePage();
	await startPush();
	const [, ...otherExercises] = await person.readExerciseNames();
	for (const exercise of otherExercises) await enterStartingWeight(exercise, '20');

	const unticked = 'button.tick[aria-pressed="false"]';
	while (await person.isShown(unticked)) {
		expect(await isFinishFilled()).toBe(false);
		await person.tap(unticked);
	}
	expect(await topBarText()).toContain('All sets done');
	expect(await isFinishFilled()).toBe(true);

	await person.tapButton('Undo last set');
	expect(await topBarText()).toContain('1 set to go');
	expect(await isFinishFilled()).toBe(false);
});

test('the top bar counts the sets, undoes the last tick, and adds an exercise', async () => {
	await switchToOnePage();
	await startPush();
	const readSetsToGo = async () => Number((await topBarText())!.match(/(\d+) sets to go/)![1]);
	const total = await readSetsToGo();
	const canUndo = async () =>
		(await person.readAttribute('[aria-label="Undo last set"]', 'aria-disabled')) !== 'true';

	expect(await canUndo()).toBe(false);
	await tick(`${BENCH}, set 1`);
	await tick(`${BENCH}, warm-up 1`);
	expect(await readSetsToGo()).toBe(total - 2);
	await vi.waitFor(async () => expect(await topBarText()).toMatch(/^\s*0:0[1-9] ·/));

	await person.tapButton('Undo last set');
	expect(await readSetsToGo()).toBe(total - 1);
	await person.tapButton('Undo last set');
	expect(await readSetsToGo()).toBe(total);
	expect(await canUndo()).toBe(false);

	const before = (await person.readExerciseNames()).length;
	await person.tapButton('Workout options');
	await person.tap('dialog[open] ::-p-aria([name="Add exercise"][role="button"])');
	await person.pickExercise('Barbell Curl');
	await vi.waitFor(async () => expect(await person.readExerciseNames()).toHaveLength(before + 1));
});

describe.each(['online', 'offline'] as const)('%s', (connection) => {
	test('the top bar’s first button opens Today, and the workout carries on', async () => {
		await switchToOnePage();
		if (connection === 'offline') {
			await person.canWorkOffline();
			server.connection.goDown();
			await person.closeApp();
			await person.reopenApp();
			await person.sees("There's no connection.");
		}
		await startPush();
		await tick(`${BENCH}, set 1`);
		await person.sees('Tap to skip');
		// The navigation is gone on a workout that was opened offline too.
		await person.open('/workout');
		await person.sees('Add exercise');
		expect(await shownNavigation()).toEqual([]);

		await person.tap(`${TOP_BAR} a`);
		await person.sees('Continue workout');
		expect(await shownNavigation()).toEqual(['.bottom-bar']);
		await person.tapLink('Continue workout');

		await person.sees('Tap to skip');
		expect(await person.readAttribute(`[aria-label="${BENCH}, set 1 done"]`, 'aria-pressed')).toBe(
			'true'
		);
		if (connection === 'offline') {
			await person.sees('1 set not sent yet');
			// The open workout stays as it is, and sends what's waiting.
			server.connection.comeBack();
		}
		// Sets are still sent while the workout is open.
		await person.hasNothingWaiting();
		expect(await person.readSetsOnServer()).toHaveLength(1);
	});
});

test('both bars stay in view and in place in every position of a folding phone', async () => {
	await switchToOnePage();
	await person.useDuo();
	await startPush();
	await person.tapButton('Start rest');
	// A field that every position types into. Some change reps in a panel instead.
	await person.retype(`Starting weight for ${PRESS} (kg)`, '7');
	await person.markPage();

	for (const position of ALL_DUO_POSITIONS) {
		await person.holdDuo(position);
		expect(await person.readFocusedField(), position).toMatchObject({ value: '7' });
		expect(await shownNavigation(), position).toEqual([]);
		expect(await person.findLayoutProblems(), position).toEqual([]);
		await expectBarsInView(position);

		const { layout, width, height, side } = DUO_POSITIONS[position];
		const bar = await person.readBox(BAR);
		if (layout === 'upright') {
			expect(bar, position).toMatchObject({ left: 0, right: width, bottom: height });
		} else {
			const edge = side === 'left' ? { left: 0 } : { right: width };
			expect(bar, position).toMatchObject({ ...edge, top: 0, bottom: height, width: 84 });
			for (const selector of [`${BAR} .control`, FINISH]) {
				expect(await person.readBox(selector), position).toMatchObject({ width: 68, height: 68 });
			}
			const [more, rest, less, finish] = await Promise.all(
				[
					`${BAR} [aria-label="15 seconds more"]`,
					`${BAR} .control`,
					`${BAR} [aria-label="15 seconds less"]`,
					FINISH
				].map((selector) => person.readBox(selector))
			);
			expect(more.top, position).toBeGreaterThanOrEqual(182);
			expect([more.top, rest.top, less.top, finish.top], position).toEqual(
				[more.top, rest.top, less.top, finish.top].toSorted((a, b) => a - b)
			);
		}
		// Open on its side or upright, reps are typed into the row. Otherwise they're a button.
		const isTyped = position === 'split' || position === 'upright';
		await person.focusAtFoot(isTyped ? repsField(2) : repsButton(2));
		await vi.waitFor(async () =>
			expect((await person.readFocusedField()).isInView, position).toBe(true)
		);
		// Back to the field that has to keep the focus through the next fold.
		await person.focusAtFoot(
			`::-p-aria([name="Starting weight for ${PRESS} (kg)"][role="textbox"])`
		);
	}
	expect(await person.isPageStillMarked()).toBe(true);
});

test('with the keyboard up, the side strip’s controls scroll below the clock and camera', async () => {
	await switchToOnePage();
	await person.useDuo();
	await startPush();
	await person.tapButton('Start rest');
	// The keyboard comes up for a field.
	await person.retype(`Starting weight for ${PRESS} (kg)`, '7');
	await person.holdDuoWithKeyboard('closed', 380);
	const more = `${BAR} [aria-label="15 seconds more"]`;

	await person.focusAtFoot(more);
	expect(await person.isInView(more)).toBe(true);
	expect((await person.readBox(more)).top).toBeGreaterThanOrEqual(182);

	await person.focusAtFoot(FINISH);
	expect(await person.isInView(FINISH)).toBe(true);
	// Scrolled past, so it's cut off where the clock starts.
	expect((await person.readBox(more)).top).toBeLessThan(182);
	expect(await person.isInView(more)).toBe(false);
});

test.each([
	{ device: 'a phone', reps: repsButton(3), ...PHONE },
	{ device: 'a desktop', reps: repsField(3), ...DESKTOP }
])('the workout fits $device, with a rest running', async ({ width, height, reps }) => {
	await switchToOnePage();
	await startPush();
	await person.tapButton('Start rest');

	expect(await person.findLayoutProblemsAtSize(width, height)).toEqual([]);
	await person.resize(width, height);
	await person.focusAtFoot(reps);
	await vi.waitFor(async () => expect((await person.readFocusedField()).isInView).toBe(true));
	await expectBarsInView(`${width}px`);
});
