import { afterEach, beforeEach, expect, test } from 'vitest';
import { defaultSetup } from '#lib/setup/index.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// Someone clears their data from Settings.

const WORD_FIELD = 'input[name="confirmation"]';
const choice = (value: string) => `input[name="whatToClear"][value="${value}"]`;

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

/** One workout with one set, and a setup that's no longer the default. */
async function trainAndChangeSetup() {
	await person.useOneSetScreen();
	await person.startWorkout('Push', '20');
	await person.logSet(20, 9);
	await person.finishEarly();
	await person.hasNothingWaiting();
	await person.open('/workouts');
	await person.tapButton('Switch to the whole workout on one page');
	await person.sees('Switched the workout screen');
}

async function openFromSettings() {
	await person.open('/settings');
	await person.tapLink('Clear data');
	await person.sees('What to clear');
}

test('"Only workouts" empties History and keeps the setup', async () => {
	await trainAndChangeSetup();
	const setupBefore = await person.readCurrentSetup();

	await openFromSettings();
	await person.tap(choice('onlyWorkouts'));
	await person.sees('1 workout and 1 set');
	expect(await person.readUsableButtons()).not.toContain('Clear workouts');
	await person.typeInto(WORD_FIELD, 'clea');
	expect(await person.readUsableButtons()).not.toContain('Clear workouts');
	await person.typeMore('r');
	await person.tapButton('Clear workouts');
	await person.sees('Your workouts were cleared.');

	// The choice and the word have to be given again, and the counts are up to date.
	expect(await person.readUsableButtons()).not.toContain('Clear data');
	await person.tap(choice('onlyWorkouts'));
	await person.sees('0 workouts and 0 sets');

	await person.open('/history');
	await person.sees('No workouts yet');
	expect(await person.readCurrentSetup()).toEqual(setupBefore);
});

test('"All training data" brings back the default setup', async () => {
	await trainAndChangeSetup();
	const before = await person.readCurrentSetup();
	expect(before.setup).not.toEqual(defaultSetup);

	await openFromSettings();
	await person.tap(choice('allTrainingData'));
	await person.sees('1 workout and 1 set');
	await person.sees('Your setup, its earlier versions and any proposed changes');
	await person.sees('Your equipment:');
	await person.sees('The exercises you added: 0 exercises');
	await person.typeInto(WORD_FIELD, 'Clear ');
	await person.tapButton('Clear all training data');
	await person.sees('All your training data was cleared.');

	const after = await person.readCurrentSetup();
	expect(after.setup).toEqual(defaultSetup);
	expect(after.revision).toBeGreaterThan(before.revision);
	await person.open('/history');
	await person.sees('No workouts yet');
});

test('a connection that drops while clearing is reported', async () => {
	await openFromSettings();
	await person.tap(choice('onlyWorkouts'));
	await person.typeInto(WORD_FIELD, 'clear');
	server.connection.goDown();
	await person.tapButton('Clear workouts');

	await person.sees("Couldn't reach Ironaut, so your data may not have been cleared.");
});
