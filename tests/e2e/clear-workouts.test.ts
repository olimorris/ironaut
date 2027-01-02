import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { signedInDevice } from '#lib/server/auth/testing.ts';
import { openDatabase } from '#lib/server/db/index.ts';
import { users } from '#lib/server/db/schema.ts';
import { clearTrainingData } from '#lib/server/training-data/clear.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// Someone deletes their workouts on one device while their phone has no connection. What the phone has
// from before mustn't come back.

const STARTING_WEIGHT_KG = 20;
const NO_WORKOUTS = 'No workouts yet';

let server: Server;
let person: Person;

beforeEach(async () => {
	server = await startServer();
	person = await Person.signUp(server, {
		username: 'Ann',
		email: 'ann@example.org',
		password: 'correct horse battery'
	});
	await person.canWorkOffline();
});

afterEach(async () => {
	await person?.close();
	await server?.stop();
});

/** Ann does this on another device that she's signed in to, which the phone hears nothing of. */
function clearOnAnotherDevice() {
	const db = openDatabase(server.databasePath);
	try {
		const ann = db.select().from(users).where(eq(users.username, 'Ann')).get()!;
		const { cookies } = signedInDevice(db, ann);
		expect(clearTrainingData(db, cookies, 'onlyWorkouts')).toEqual({ cleared: true });
	} finally {
		db.$client.close();
	}
}

/** Nothing from before the clear is on the server, on the phone, in History or on Today. */
async function nothingIsLeft() {
	await person.hasNothingWaiting();
	expect(await person.readWorkoutsOnServer()).toEqual([]);
	await person.open('/history');
	await person.sees(NO_WORKOUTS);
	await person.open('/');
	await person.sees('Next workout');
	expect(await person.readScreen()).not.toContain('Continue workout');

	// Nor is it kept for when there's no connection.
	server.connection.goDown();
	await person.closeApp();
	await person.reopenApp();
	await person.sees("There's no connection.");
	await person.sees('Next workout');
	expect(await person.readScreen()).not.toMatch(/Continue workout|not sent yet/);
}

const BENCH = 'Barbell Bench Press';
const tick = (row: string) => person.tapButton(`${BENCH}, ${row} done`);

/** Starts Push on the screen that shows the whole workout, from a Today that's already open. */
async function startPushOnOnePage() {
	await person.tapButton('Start Push');
	await person.sees('Finish workout');
	await person.retype(`Starting weight for ${BENCH} (kg)`, '60');
	await person.tap('section.exercise:has(input:focus) button[type="submit"]');
	await vi.waitFor(async () =>
		expect(await person.readScreen()).not.toContain(`Starting weight for ${BENCH}`)
	);
}

describe('a phone that was offline when its owner deleted their workouts', () => {
	test('ends the workout that is open, and never sends its sets', async () => {
		await person.tapStart('Push');
		await person.logSet(STARTING_WEIGHT_KG, 9);
		await person.hasNothingWaiting();
		await person.loseConnection(server);
		await person.logSet(STARTING_WEIGHT_KG, 8);
		await person.logSet(STARTING_WEIGHT_KG, 7);
		await person.sees('2 sets not sent yet');

		clearOnAnotherDevice();
		server.connection.comeBack();

		await person.sees('Next workout');
		await nothingIsLeft();
	});

	test('drops a workout that was started and left with no connection', async () => {
		server.connection.goDown();
		await person.closeApp();
		await person.reopenApp();
		await person.tapStart('Push');
		await person.logSet(STARTING_WEIGHT_KG, 9);
		await person.closeApp();
		await person.reopenApp();
		await person.sees('1 set not sent yet');

		clearOnAnotherDevice();
		await person.waitForReopening(() => server.connection.comeBack());

		await nothingIsLeft();
	});

	test('stops showing them in a History that was already open', async () => {
		await person.tapStart('Push');
		await person.logSet(STARTING_WEIGHT_KG, 9);
		await person.finishEarly();
		await person.hasNothingWaiting();
		await person.open('/history');
		await person.sees('Push');
		await person.loseConnection(server);

		clearOnAnotherDevice();
		server.connection.comeBack();

		await person.sees(NO_WORKOUTS);
	});

	test('sends all of a workout that was started since, before it heard', async () => {
		server.connection.goDown();
		await person.closeApp();
		await person.reopenApp();
		clearOnAnotherDevice();

		await person.tapStart('Push');
		const logged = [
			await person.logSet(STARTING_WEIGHT_KG, 9),
			await person.logSet(STARTING_WEIGHT_KG, 8)
		];
		await person.finishEarly();
		await person.sees('2 sets not sent yet');
		await person.waitForReopening(() => server.connection.comeBack());
		await person.hasNothingWaiting();

		expect(await person.readWorkoutsOnServer()).toMatchObject([{ setupDay: 'push', sets: logged }]);
	});
});

describe('a phone with a workout on one page, offline when its owner deleted their workouts', () => {
	beforeEach(async () => {
		await person.open('/workouts');
		await person.tapButton('Switch to the whole workout on one page');
		await person.sees('Switched the workout screen');
		await person.open('/');
		await person.sees('Next workout');
		await person.hasSavedSetup(2);
	});

	test('ends it, and never sends its sets', async () => {
		await startPushOnOnePage();
		await tick('set 1');
		await person.hasNothingWaiting();
		await person.loseConnection(server);
		await tick('set 2');
		await person.tap(`button[aria-label^="Reps for ${BENCH}, set 3:"]`);
		await person.retype('Reps', '5');
		await person.tapButton('Close');
		await person.sees('1 set not sent yet');

		clearOnAnotherDevice();
		server.connection.comeBack();

		await person.sees('Next workout');
		await nothingIsLeft();
	});

	test('sends all of one that was started since, before it heard', async () => {
		server.connection.goDown();
		await person.closeApp();
		await person.reopenApp();
		clearOnAnotherDevice();

		await startPushOnOnePage();
		await tick('set 1');
		await tick('set 2');
		await person.finishEarly();
		await person.sees('2 sets not sent yet');
		await person.waitForReopening(() => server.connection.comeBack());
		await person.hasNothingWaiting();

		expect(await person.readSetsOnServer()).toMatchObject([
			{ exercise: BENCH, weightKg: 60 },
			{ exercise: BENCH, weightKg: 60 }
		]);
	});
});
