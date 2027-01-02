import { afterEach, beforeEach, expect, test } from 'vitest';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// The screen that a finished workout leaves behind, saying what changed.

const BENCH = 'Barbell Bench Press';
const PRESS = 'Dumbbell Shoulder Press';
const HEADINGS = ['Exercise', 'Today (kg)', 'Next time (kg)'];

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

const tick = (row: string) => person.tapButton(`${row} done`);

async function startOnePagePush() {
	await person.open('/');
	// After a Push workout it's no longer the next one.
	await person.tapButton('Push');
	await person.tapButton('Start Push');
	await person.sees('Finish workout');
}

async function switchToOnePage() {
	await person.open('/workouts');
	await person.tapButton('Switch to the whole workout on one page');
	await person.sees('Switched the workout screen');
}

async function giveStartingWeight(exercise: string, weight: string) {
	await person.retype(`Starting weight for ${exercise} (kg)`, weight);
	await person.tap(`section.exercise:has(input:focus) button[type="submit"]`);
	await expect.poll(() => person.readScreen()).not.toContain(`Starting weight for ${exercise}`);
}

/** Checks what every Finish screen has, and returns its table without the headings. */
async function readFinishScreen() {
	await person.sees('Push done');
	// The time depends on how fast the machine running the test is.
	expect(await person.readScreen()).toContain('minute');
	const [headings, ...rows] = await person.readTable();
	expect(headings).toEqual(HEADINGS);
	expect(await person.readMainButtons()).toEqual(['Go to Today']);
	expect(await person.readScrollTop()).toBe(0);
	return rows;
}

test('the last set on the one-set screen opens it, and so does finishing early', async () => {
	await person.open('/');
	await person.tapStart('Push');
	await person.logSetsLeft(20, () => 6);

	const rows = await readFinishScreen();
	expect(rows).toHaveLength(5);
	expect(rows[0]).toEqual([`${BENCH} No earlier result`, '20 × 6', '20 × 7']);
	expect(await person.readScreen()).not.toContain('You beat last time');
	await person.leaveFinishScreen();

	await person.tapStart('Pull');
	await person.logSet(20, 6);
	await person.confirmFinish();
	await person.sees('Pull done');
	expect(await person.readTable()).toHaveLength(2);
	await person.leaveFinishScreen();
});

test('finishing on the one-page screen opens it, with what beat last time', async () => {
	await switchToOnePage();
	await startOnePagePush();
	await giveStartingWeight(BENCH, '60');
	await tick(`${BENCH}, set 1`);
	await person.finishEarly();

	await startOnePagePush();
	await person.tap(`button[aria-label^="Reps for ${BENCH}, set 1:"]`);
	await person.retype('Reps', '9');
	await person.tapButton('Close');
	await tick(`${BENCH}, set 1`);
	await giveStartingWeight(PRESS, '20');
	await tick(`${PRESS}, set 1`);
	await person.confirmFinish();

	expect(await readFinishScreen()).toEqual([
		[`${BENCH} Beat last time`, '60 × 9', '60 × 10'],
		[`${PRESS} No earlier result`, '20 × 8', '20 × 9']
	]);
	await person.sees('You beat last time on 1 of 2 exercises.');
	await person.leaveFinishScreen();
});

test('it works offline, and stays when the sets are sent', async () => {
	await person.canWorkOffline();
	server.connection.goDown();
	await person.closeApp();
	await person.reopenApp();
	await person.sees("There's no connection.");

	await person.tapStart('Push');
	await person.logSet(20, 6);
	await person.confirmFinish();

	const rows = await readFinishScreen();
	expect(rows).toEqual([[`${BENCH} No earlier result`, '20 × 6', '20 × 7']]);
	await person.sees('1 set not sent yet');

	await person.markPage();
	server.connection.comeBack();
	await person.returnToApp();
	await person.hasNothingWaiting();
	expect(await person.isPageStillMarked()).toBe(true);
	expect(await readFinishScreen()).toEqual(rows);

	await person.leaveFinishScreen();
});
