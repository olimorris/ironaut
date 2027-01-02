import { afterEach, beforeEach, expect, test } from 'vitest';
import type { WorkoutSet } from '#lib/history/index.ts';
import type { Connection } from './connection.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// "A full workout can be logged in flight mode and syncs once, with no duplicates."

const STARTING_WEIGHT_KG = 20;
/** The default setup's Push day has 5 exercises of 3 sets. */
const PUSH_SET_COUNT = 15;

let server: Server;
let person: Person;

beforeEach(async () => {
	server = await startServer();
	person = await Person.signUp(server, {
		username: 'Ann',
		email: 'ann@example.org',
		password: 'correct horse battery'
	});
	await person.useOneSetScreen();
	await person.canWorkOffline();
});

afterEach(async () => {
	await person?.close();
	await server?.stop();
});

/** The IDs of the sets that reached the app, once for each time they did. */
const sentSetIds = ({ requests }: Connection) =>
	requests
		.filter(({ method, path }) => method === 'POST' && path === '/api/v1/sets')
		.map(({ body }) => (JSON.parse(body) as WorkoutSet).id);

/** Does the Push day with no connection, closing the app part-way and at the end. */
async function logPushOffline() {
	server.connection.goDown();
	await person.closeApp();
	await person.reopenApp();
	await person.sees("There's no connection.");

	await person.tapStart('Push');
	const firstSet = await person.logSet(STARTING_WEIGHT_KG, 9);
	await person.closeApp();
	await person.reopenApp();
	await person.continueWorkout();
	const otherSets = await person.logRestOfWorkout(STARTING_WEIGHT_KG, (index) => 6 + (index % 4));
	const logged = [firstSet, ...otherSets];
	expect(logged).toHaveLength(PUSH_SET_COUNT);

	await person.closeApp();
	await person.reopenApp();
	await person.sees(`${PUSH_SET_COUNT} sets not sent yet`);
	expect(sentSetIds(server.connection)).toEqual([]);
	return logged;
}

test('a workout logged offline is sent once when the connection returns', async () => {
	const logged = await logPushOffline();

	server.connection.comeBack();
	await person.hasNothingWaiting();

	const workouts = await person.readWorkoutsOnServer();
	expect(workouts).toMatchObject([{ setupDay: 'push', sets: logged }]);
	expect(sentSetIds(server.connection).sort()).toEqual(workouts[0].setIds.sort());
});

test('a set or workout whose reply is lost is sent again, and stored once', async () => {
	const logged = await logPushOffline();
	const { connection } = server;

	const sessionReplyLost = connection.loseNextReply('POST', '/api/v1/sessions');
	let setReplyLost: Promise<void>;
	await person.waitForReopening(async () => {
		connection.comeBack();
		await sessionReplyLost;
		// The page that opens can send the set at once.
		setReplyLost = connection.loseNextReply('POST', '/api/v1/sets');
	});
	// Coming back to the app sends again straight away. It might otherwise wait 30 seconds.
	await person.returnToApp();
	await setReplyLost!;
	await person.returnToApp();
	await person.hasNothingWaiting();

	const workouts = await person.readWorkoutsOnServer();
	expect(workouts).toMatchObject([{ setupDay: 'push', sets: logged }]);
	// Only the first set was sent twice.
	const [firstSetId] = workouts[0].setIds;
	expect(sentSetIds(connection).sort()).toEqual([firstSetId, ...workouts[0].setIds].sort());
});
