import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
import type { Setup, SetupExport } from '#lib/setup/index.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// The rest timer and supersets on the screen with the whole workout on one page.

const BENCH = 'Barbell Bench Press';
const PRESS = 'Dumbbell Shoulder Press';
const INCLINE = 'Incline Dumbbell Bench Press';

/** What a phone taps for the press's second set, and what a wider layout types into. */
const REPS_BUTTON = `button[aria-label^="Reps for ${PRESS}, set 2:"]`;
const REPS_FIELD = `input[aria-label="Reps for ${PRESS}, set 2"]`;
const TIMER = '[role="timer"]';
/** The countdown that's drawn. The timer is for screen readers only. */
const DRAWN_COUNTDOWN = '.workout-bar .control .type-table-number';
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

/** One day: a superset of two, then an exercise of its own. */
function restingSetup(): Setup {
	const setup = structuredClone(defaultSetup);
	const [bench, press, incline] = setup.programme.days.push.exercises;
	const plain = { warmup: undefined, sets: 2 };
	setup.screens.workoutStyle = 'one-page';
	setup.programme.rotation = ['push'];
	setup.programme.days = {
		push: {
			name: 'Push',
			exercises: [
				{ ...bench, ...plain, restSeconds: 60, superset: 'a' },
				{ ...press, ...plain, restSeconds: 90, superset: 'a' },
				{ ...incline, ...plain, restSeconds: 180 }
			]
		}
	};
	return setup;
}

async function startResting() {
	const folder = mkdtempSync(join(tmpdir(), 'ironaut-e2e-files-'));
	const path = join(folder, 'setup.json');
	const file: SetupExport = { format: 'ironaut-export/1', setup: restingSetup(), exercises: [] };
	writeFileSync(path, JSON.stringify(file));
	try {
		await person.importSetup(path);
		await person.acceptProposal();
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
	await person.open('/');
	await person.tapButton('Start Push');
	await person.sees('Add exercise');
	for (const exercise of [BENCH, PRESS, INCLINE]) {
		await person.retype(`Starting weight for ${exercise} (kg)`, '20');
		await person.tap(`section.exercise:has(input:focus) button[type="submit"]`);
		await vi.waitFor(async () =>
			expect(await person.readScreen()).not.toContain(`Starting weight for ${exercise}`)
		);
	}
}

const tick = (row: string) => person.tapButton(`${row} done`);

const readSecondsLeft = async () => {
	const time = await person.readText(TIMER);
	if (time === null) return null;
	const [minutes, seconds] = time.split(':').map(Number);
	return minutes * 60 + seconds;
};

/** The countdown runs while the test does, so it's a little under what it started at. */
async function expectAbout(seconds: number) {
	await vi.waitFor(async () => {
		const left = await readSecondsLeft();
		expect(left).toBeGreaterThan(seconds - 12);
		expect(left).toBeLessThanOrEqual(seconds);
	});
}

test('a superset rests only after each round, and the countdown can be changed', async () => {
	await startResting();
	await person.sees('Superset, 1 of 2');
	await person.sees('Superset, 2 of 2');

	await tick(`${BENCH}, set 1`);
	expect(await readSecondsLeft()).toBeNull();
	await tick(`${PRESS}, set 1`);
	await expectAbout(90);

	await person.tapButton('15 seconds more');
	await expectAbout(105);
	await person.tapButton('15 seconds less');
	await person.tapButton('15 seconds less');
	await expectAbout(75);
	await person.tapButton('Skip rest');
	expect(await readSecondsLeft()).toBeNull();

	await tick(`${INCLINE}, set 1`);
	await expectAbout(180);
	await tick(`${INCLINE}, set 1`);
	expect(await readSecondsLeft()).toBeNull();

	await person.tapButton('Start rest');
	await expectAbout(120);
	for (let press = 0; press < 8; press++) await person.tapButton('15 seconds less');
	await person.sees('Rest over');
	await person.tapButton('Dismiss rest over');
	await vi.waitFor(async () => expect(await person.readScreen()).not.toContain('Rest over'));
});

/** Starts a rest by hand and shortens it until it has 15 seconds left at most. */
async function startShortRest() {
	await person.tapButton('Start rest');
	for (let press = 0; press < 7; press++) await person.tapButton('15 seconds less');
	await expectAbout(15);
}

test('when the time runs out, the focus moves only if it was on a button that goes or changes', async () => {
	await startResting();

	await startShortRest();
	await person.focusButton('15 seconds more');
	await person.sees('Rest over');
	await vi.waitFor(async () => expect(await person.readFocusedName()).toBe('Dismiss rest over'));
	await person.tapButton('Dismiss rest over');

	// The rest control stays, so it keeps the focus.
	await startShortRest();
	await person.focusButton('Skip rest');
	await person.sees('Rest over');
	expect(await person.readFocusedName()).toBe('Dismiss rest over');
	await person.tapButton('Dismiss rest over');

	await startShortRest();
	await person.focusAtFoot(REPS_BUTTON);
	await person.sees('Rest over');
	expect(await person.readFocusedName()).toContain(`Reps for ${PRESS}, set 2:`);
});

test('a rest and its changes are kept through a reload with no connection', async () => {
	await person.canWorkOffline();
	await startResting();
	server.connection.goDown();
	await person.closeApp();
	await person.reopenApp();
	await person.open('/workout');

	await tick(`${PRESS}, set 1`);
	await person.tapButton('15 seconds more');
	await expectAbout(105);
	await person.hasSavedRest(105);
	await person.open('/workout');
	await expectAbout(105);

	await person.tapButton('Skip rest');
	await person.hasSavedRest(null);
	await person.open('/workout');
	await person.sees('Start rest');
	expect(await readSecondsLeft()).toBeNull();
});

test('the countdown stays in view, and covers neither the focused field nor Finish', async () => {
	await startResting();
	await tick(`${INCLINE}, set 1`);

	for (const end of ['top', 'foot'] as const) {
		await person.scrollToEnd(end);
		expect(await person.isInView(DRAWN_COUNTDOWN), end).toBe(true);
		expect(await person.isInView(FINISH), end).toBe(true);
	}

	await person.useDuo();
	await person.open('/workout');
	for (const position of ['closed', 'split', 'upright', 'leftHalf', 'rightHalf'] as const) {
		await person.holdDuo(position);
		await person.scrollToEnd('top');
		expect(await person.isInView(DRAWN_COUNTDOWN), position).toBe(true);
		expect(await person.isInView(FINISH), position).toBe(true);

		// Open on its side or upright, reps are typed into the row. Otherwise they're a button.
		const isTyped = position === 'split' || position === 'upright';
		await person.focusAtFoot(isTyped ? REPS_FIELD : REPS_BUTTON);
		await vi.waitFor(async () =>
			expect((await person.readFocusedField()).isInView, position).toBe(true)
		);
		expect(await person.findLayoutProblems(), position).toEqual([]);
	}
});
