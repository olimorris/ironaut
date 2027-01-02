import { afterAll, beforeAll, expect, test } from 'vitest';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// "A new user can complete and log a workout without connecting an agent."

const STARTING_WEIGHT_KG = 20;
/** The default setup's Push day has 5 exercises of 3 sets. */
const PUSH_SET_COUNT = 15;

let server: Server;
let person: Person;

beforeAll(async () => {
	server = await startServer();
	person = await Person.signUp(server, {
		username: 'Ann',
		email: 'ann@example.org',
		password: 'correct horse battery'
	});
	await person.useOneSetScreen();
});

afterAll(async () => {
	await person?.close();
	await server?.stop();
});

test('a new user does a whole workout from the default setup, and it is in History', async () => {
	await person.tapStart('Push');
	const logged = await person.logRestOfWorkout(STARTING_WEIGHT_KG, (index) => 6 + (index % 4));
	expect(logged).toHaveLength(PUSH_SET_COUNT);

	await person.sees('Start Pull');
	await person.hasNothingWaiting();
	expect(await person.readWorkoutsOnServer()).toMatchObject([{ setupDay: 'push', sets: logged }]);

	await person.open('/history');
	await person.tapLink('Push');
	// The list has the exercises too, but only the workout's own page has its sets.
	await person.sees(`${STARTING_WEIGHT_KG} kg × 6 reps`);
	const setsInHistory = (await person.readScreen()).match(/\d+ kg × \d+ reps/g);
	expect(setsInHistory).toEqual(
		logged.map(({ weightKg, fullReps }) => `${weightKg} kg × ${fullReps} reps`)
	);
});
