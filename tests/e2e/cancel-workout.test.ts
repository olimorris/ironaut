import { afterEach, beforeEach, expect, test } from 'vitest';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// A workout that's cancelled leaves nothing behind, on the phone or the server.

const BENCH = 'Barbell Bench Press';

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

/** The bodies of the requests that reached the app at this address. */
const bodiesSentTo = (address: string) =>
	server.connection.requests
		.filter(({ method, path }) => method === 'POST' && path === address)
		.map(({ body }) => JSON.parse(body));

async function expectNothingInHistory() {
	await person.open('/history');
	await person.sees('History');
	expect(await person.readScreen()).not.toContain('Push');
	await person.open('/');
	await person.sees('Start Push');
	expect(await person.readScreen()).not.toContain('Continue workout');
}

test('a workout cancelled offline takes back sent sets, and never sends the others', async () => {
	const { connection } = server;
	await person.useOneSetScreen();
	await person.startWorkout('Push', '60');
	await person.saveSet();
	await person.hasNothingWaiting();
	const replyLost = connection.loseNextReply('POST', '/api/v1/sets');
	await person.saveSet();
	await replyLost;
	await person.loseConnection(server);
	await person.saveSet();
	await person.sees('2 sets not sent yet');

	await person.tapButton('Finish workout');
	await person.tapButton('Cancel workout');
	await person.sees('This deletes 3 done sets.');
	await person.tapButton('Keep workout');
	expect(await person.readPanel()).toBeNull();
	await person.sees('2 sets not sent yet');

	await person.tapButton('Finish workout');
	await person.tapButton('Cancel workout');
	await person.tapButton('Cancel workout');
	await person.sees('Next workout');
	await person.closeApp();
	await person.reopenApp();
	await expectNothingInHistory();

	await person.waitForReopening(() => connection.comeBack());
	await person.hasNothingWaiting();
	expect(await person.readSetsOnServer()).toEqual([]);
	// The third set was only ever on the phone.
	const sentIds = bodiesSentTo('/api/v1/sets').map(({ id }) => id);
	expect(sentIds).toHaveLength(2);
	const edits = bodiesSentTo('/api/v1/sets/edits');
	expect(edits.every(({ isRemoved }) => isRemoved)).toBe(true);
	// The app reloads as it reconnects, which can cut off a removal, and then it's sent again.
	const removedIds = new Set(edits.map(({ set }) => set.id));
	expect([...removedIds].sort()).toEqual(sentIds.sort());
	await expectNothingInHistory();
});

test('a workout on one page can be cancelled from its options once every set is ticked', async () => {
	await person.open('/');
	await person.tapButton('Start an empty workout');
	await person.tapButton('Workout options');
	await person.tapButton('Cancel workout');
	await person.sees('No sets are done, so none will be deleted.');
	await person.tapButton('Keep workout');

	await person.tapButton('Add exercise');
	await person.pickExercise(BENCH);
	await person.retype(`Starting weight for ${BENCH} (kg)`, '60');
	await person.tap('section.exercise form button[type="submit"]');
	const ticks = (await person.readUsableButtons()).filter((name) => name.endsWith(' done'));
	for (const tick of ticks) await person.tapButton(tick);
	await person.sees('All sets done');
	await person.hasNothingWaiting();
	expect(await person.readSetsOnServer()).toHaveLength(ticks.length);

	await person.tapButton('Workout options');
	await person.tapButton('Cancel workout');
	await person.sees(`This deletes ${ticks.length} done sets.`);
	await person.tapButton('Cancel workout');
	await person.sees('Next workout');
	await person.hasNothingWaiting();
	expect(await person.readSetsOnServer()).toEqual([]);
	await expectNothingInHistory();
});
