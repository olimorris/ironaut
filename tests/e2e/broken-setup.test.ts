import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { defaultSetup, type Setup, type SetupExport } from '#lib/setup/index.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// "A broken setup can't stop a workout or lose a set."

const STARTING_WEIGHT_KG = 20;
const WARNING = 'Your latest setup has a mistake in it';

/** Not the built-in setup, which the app could fall back to without keeping this one. */
const workingSetup: Setup = {
	...defaultSetup,
	name: 'Short plan',
	screens: { ...defaultSetup.screens, workoutStyle: 'one-set' },
	programme: {
		rotation: ['short'],
		days: {
			short: {
				name: 'Short day',
				exercises: [
					{ exercise: 'barbell-row', sets: 2, repRange: [6, 10], progression: 'double' },
					{ exercise: 'dumbbell-curl', sets: 2, repRange: [8, 12], progression: 'double' }
				]
			}
		}
	}
};
const WORKING_REVISION = 2;
const BROKEN_REVISION = 3;
const SET_COUNT = 4;

const brokenSetups: { fault: string; setup: unknown }[] = [
	{ fault: "isn't a setup at all", setup: 'nonsense' },
	{ fault: 'has no progression rules', setup: { ...workingSetup, progression: {} } },
	{
		fault: 'has a screen with no way to save a set',
		setup: { ...workingSetup, screens: { workout: [{ component: 'hologram' }] } }
	}
];

let server: Server;
let person: Person;
let filesFolder: string;

beforeEach(async () => {
	filesFolder = mkdtempSync(join(tmpdir(), 'ironaut-e2e-files-'));
	server = await startServer();
	person = await Person.signUp(server, {
		username: 'Ann',
		email: 'ann@example.org',
		password: 'correct horse battery'
	});
	const file: SetupExport = { format: 'ironaut-export/1', setup: workingSetup, exercises: [] };
	const path = join(filesFolder, 'short-plan.json');
	writeFileSync(path, JSON.stringify(file));
	await person.importSetup(path);
	await person.acceptProposal();
	await person.open('/');
	await person.sees('Start Short day');
	await person.hasSavedSetup(WORKING_REVISION);
	await person.canWorkOffline();
});

afterEach(async () => {
	await person?.close();
	await server?.stop();
	rmSync(filesFolder, { recursive: true, force: true });
});

/** Puts it in the database, because the server refuses a broken setup from anyone. */
function makeCurrent(setup: unknown) {
	const database = new Database(server.databasePath);
	try {
		database
			.prepare(
				`insert into setup_revisions (user_id, revision, setup, created_at)
				select user_id, ?, ?, created_at from setup_revisions where revision = ?`
			)
			.run(BROKEN_REVISION, JSON.stringify(setup), WORKING_REVISION);
	} finally {
		database.close();
	}
}

const repsOfEachSet = (index: number) => 8 + index;

describe.each(brokenSetups)('a setup that $fault', ({ setup }) => {
	test('arrives before a workout, which uses the last one that worked', async () => {
		makeCurrent(setup);
		await person.open('/');
		await person.sees(WARNING);
		await person.sees('New workouts use Short plan until');

		await person.tapStart('Short day');
		const logged = await person.logRestOfWorkout(STARTING_WEIGHT_KG, repsOfEachSet);
		expect(logged).toHaveLength(SET_COUNT);
		await person.hasNothingWaiting();
		expect(await person.readWorkoutsOnServer()).toMatchObject([
			{ setupDay: 'short', setupRevisions: [WORKING_REVISION], sets: logged }
		]);
	});

	test('arrives during a workout, which carries on with every set', async () => {
		const { connection } = server;
		await person.tapStart('Short day');
		const sentSet = await person.logSet(STARTING_WEIGHT_KG, 8);
		await person.hasNothingWaiting();

		// The phone gets the broken setup when it reconnects, with a set still waiting to be sent.
		connection.goDown();
		const waitingSet = await person.logSet(STARTING_WEIGHT_KG, 9);
		await person.sees('1 set not sent yet');
		await person.closeApp();
		makeCurrent(setup);
		connection.comeBack();
		await person.reopenApp();
		await person.hasReceivedBrokenSetup(BROKEN_REVISION);

		await person.continueWorkout();
		const otherSets = await person.logRestOfWorkout(STARTING_WEIGHT_KG, repsOfEachSet);
		const logged = [sentSet, waitingSet, ...otherSets];
		expect(logged).toHaveLength(SET_COUNT);
		await person.sees(WARNING);
		await person.hasNothingWaiting();
		expect(await person.readWorkoutsOnServer()).toMatchObject([
			{ setupDay: 'short', setupRevisions: [WORKING_REVISION], sets: logged }
		]);
	});
});
