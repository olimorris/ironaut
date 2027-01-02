import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
import type { Setup, SetupExport } from '#lib/setup/index.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// Starting an empty workout, and saving what changed in a workout to the setup.

const BENCH = 'Barbell Bench Press';
const PRESS = 'Dumbbell Shoulder Press';
const CURL = 'Barbell Curl';

const { push } = defaultSetup.programme.days;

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
});

afterEach(async () => {
	await person?.close();
	await server?.stop();
	rmSync(filesFolder, { recursive: true, force: true });
});

const tick = (row: string) => person.tapButton(`${row} done`);

async function giveStartingWeight(exercise: string, weight: string) {
	await person.retype(`Starting weight for ${exercise} (kg)`, weight);
	await person.tap(`section.exercise:has(input:focus) button[type="submit"]`);
	await vi.waitFor(async () =>
		expect(await person.readScreen()).not.toContain(`Starting weight for ${exercise}`)
	);
}

async function addExercise(name: string) {
	await person.tapButton('Add exercise');
	await person.pickExercise(name);
	await vi.waitFor(async () => expect(await person.readExerciseNames()).toContain(name));
}

const finishWithSetsLeft = () => person.confirmFinish();

/** Finishes, and opens the offer from the Finish screen. */
async function finishAndOpenOffer(offer: 'Update Push' | 'Save as a new workout') {
	await finishWithSetsLeft();
	await person.tapLink(offer);
}

/** Starts Push on the one-page screen, with a first set of the bench press ticked. */
async function startPush() {
	await person.open('/workouts');
	await person.tapButton('Switch to the whole workout on one page');
	await person.sees('Switched the workout screen');
	await person.open('/');
	await person.tapButton('Start Push');
	await giveStartingWeight(BENCH, '60');
	await tick(`${BENCH}, set 1`);
}

/** Adds a curl to the workout, and ticks a set of it. */
async function addCurl() {
	await addExercise(CURL);
	await giveStartingWeight(CURL, '20');
	await tick(`${CURL}, set 1`);
}

const readDays = async () => (await person.readCurrentSetup()).setup.programme.days;

/** Puts a setup into effect from elsewhere, or only proposes it. */
async function importSetup(setup: Setup) {
	const path = join(filesFolder, 'setup.json');
	const file: SetupExport = { format: 'ironaut-export/1', setup, exercises: [] };
	writeFileSync(path, JSON.stringify(file));
	await person.importSetup(path);
}

/** Puts it in the database, because the server refuses a setup that it can't read. */
function storeUnreadableSetup(revision: number) {
	const database = new Database(server.databasePath);
	try {
		database
			.prepare(
				`insert into setup_revisions (user_id, revision, setup, created_at)
				select user_id, ?, ?, created_at from setup_revisions where revision = ?`
			)
			.run(revision, JSON.stringify({ ...defaultSetup, schema: 'ironaut/99' }), revision - 1);
	} finally {
		database.close();
	}
}

test('an empty workout done offline is saved as a new workout once online', async () => {
	await person.canWorkOffline();
	await person.open('/');
	server.connection.goDown();
	await person.closeApp();
	await person.reopenApp();
	await person.sees("There's no connection.");

	// The setup uses one set at a time, and an empty workout is on one page all the same.
	await person.open('/workouts');
	await person.tapButton('Start empty workout');
	await person.sees('Finish workout');
	expect(await person.readExerciseNames()).toEqual([]);
	await person.open('/workouts');
	expect(await person.canPress('Start empty workout')).toBe(false);
	await person.open('/workout');

	await addExercise(BENCH);
	await giveStartingWeight(BENCH, '60');
	await tick(`${BENCH}, set 1`);
	await tick(`${BENCH}, set 2`);
	await addCurl();
	await person.tapButton(`Options for ${CURL}`);
	await person.tapButton('Move up');
	await vi.waitFor(async () => expect(await person.readFocusedName()).toBe(`Options for ${CURL}`));
	await person.hasSavedExerciseOrder(['barbell-curl', 'barbell-bench-press']);
	await person.open('/workout');
	expect(await person.readExerciseNames()).toEqual([CURL, BENCH]);
	await finishAndOpenOffer('Save as a new workout');

	await person.sees('Save as a new workout?');
	await person.sees('Saving needs a connection.');
	await person.sees('3 sets');
	expect(await person.canPress('Save workout')).toBe(false);

	// It's kept through closing the app, and listed on Workouts.
	await person.closeApp();
	await person.reopenApp();
	await person.open('/workouts');
	await person.tapLink('Save as a new workout');
	await person.sees('Saving needs a connection.');
	await person.retype('Name', 'Arms');
	// The app opens the page again by itself once it's online.
	await person.hasSavedTypedName('Arms');

	server.connection.comeBack();
	await vi.waitFor(async () => expect(await person.canPress('Save workout')).toBe(true), {
		timeout: 20_000
	});
	expect(await person.readNamedField('Name')).toBe('Arms');
	await person.hasNothingWaiting();
	expect((await person.readCurrentSetup()).revision).toBe(1);

	// The server saves it, but the reply is lost.
	const lost = server.connection.loseNextReply('POST', '/workouts?/save');
	await person.tapButton('Save workout');
	await lost;
	await person.sees('your change may not have been saved');
	await person.tapButton('Save workout');
	await person.sees('Saved Arms');

	const { revision, setup } = await person.readCurrentSetup();
	expect(revision).toBe(2);
	expect(setup.programme.rotation).toEqual(['push', 'pull', 'legs', 'arms']);
	expect(setup.programme.days.arms.exercises.map(({ exercise, sets }) => [exercise, sets])).toEqual(
		[
			['barbell-curl', 1],
			['barbell-bench-press', 2]
		]
	);
	expect(await person.readSetsOnServer()).toHaveLength(3);
	expect(await person.readScreen()).not.toContain('Not saved to your setup yet');
});

test('a changed workout is updated, and Undo puts it back', async () => {
	await startPush();
	await addCurl();
	await person.tapButton(`Options for ${PRESS}`);
	await person.tapButton('Remove exercise');
	await finishAndOpenOffer('Update Push');

	await person.sees('Update Push?');
	await person.sees(`Add ${CURL}, 1 set`);
	await person.sees(`Remove ${PRESS}`);
	expect((await person.readCurrentSetup()).revision).toBe(2);

	await person.tapButton('Update workout');
	await person.sees('Saved Push');
	const { revision } = await person.readCurrentSetup();
	expect(revision).toBe(3);
	const { exercises } = (await readDays()).push;
	expect(exercises.slice(0, -1)).toEqual(push.exercises.toSpliced(1, 1));
	expect(exercises.at(-1)).toMatchObject({ exercise: 'barbell-curl', sets: 1 });

	await person.undoLastChange();
	await person.sees('Restored the setup you had before');
	expect((await readDays()).push).toEqual(push);
});

test('saying no leaves the setup and History as they are', async () => {
	await startPush();
	await addCurl();
	await finishAndOpenOffer('Update Push');
	await person.sees('Update Push?');
	await person.hasNothingWaiting();

	await person.tapButton("Don't update");
	await person.sees('Next workout');
	await person.hasNoSavedOffers();

	expect((await person.readCurrentSetup()).revision).toBe(2);
	expect(await person.readSetsOnServer()).toHaveLength(2);
	await person.open('/workouts');
	await person.sees('Start empty workout');
	expect(await person.readScreen()).not.toContain('Not saved to your setup yet');
});

test('a workout done as planned makes no offer', async () => {
	await person.open('/workouts');
	await person.tapButton('Switch to the whole workout on one page');
	await person.sees('Switched the workout screen');
	await person.open('/');
	await person.tapButton('Start Push');
	await giveStartingWeight(BENCH, '60');
	await tick(`${BENCH}, set 1`);

	await finishWithSetsLeft();

	await person.sees('Push done');
	expect(await person.readScreen()).not.toContain('Update Push');
	await person.leaveFinishScreen();
});

describe('before saving', () => {
	test('a workout changed elsewhere since it was started is not updated', async () => {
		await startPush();
		await addCurl();
		const changed = (await person.readCurrentSetup()).setup;
		changed.programme.days.push.name = 'Chest';
		await importSetup(changed);
		await person.acceptProposal();

		await person.open('/workout');
		await finishAndOpenOffer('Update Push');

		await person.sees("Push was changed after you started this workout, so it can't be updated.");
		await person.tapButton('Dismiss');
		await person.sees('Next workout');
		expect((await readDays()).push.exercises).toEqual(push.exercises);
	});

	test('a setup changed while the offer is open is not overwritten, and trying again works', async () => {
		await startPush();
		await addCurl();
		await finishAndOpenOffer('Update Push');
		await person.sees('Update Push?');
		await vi.waitFor(async () => expect(await person.canPress('Update workout')).toBe(true));

		const changed = (await person.readCurrentSetup()).setup;
		changed.programme.days.pull.name = 'Back';
		await person.inAnotherTab(async () => {
			await importSetup(changed);
			await person.acceptProposal();
			await importSetup({ ...changed, name: 'Proposed' });
		});
		expect(await person.readScreen()).not.toContain('A change is waiting for you on Setup');

		await person.tapButton('Update workout');
		await person.sees('Not saved, because your setup had changed.');
		// Only the latest setup has this.
		await person.sees('A change is waiting for you on Setup');
		const { revision, setup } = await person.readCurrentSetup();
		expect(revision).toBe(3);
		expect(setup.programme.days.push).toEqual(push);

		await person.tapButton('Update workout');
		await person.sees('Saved Push');
		expect((await person.readCurrentSetup()).revision).toBe(4);
		const days = await readDays();
		expect(days.pull.name).toBe('Back');
		expect(days.push.exercises.at(-1)).toMatchObject({ exercise: 'barbell-curl', sets: 1 });
	});

	test("a setup in a format that can't be read can't be saved to, and the offer is kept", async () => {
		await startPush();
		await addCurl();
		storeUnreadableSetup(3);

		await finishAndOpenOffer('Update Push');

		await person.sees("this version of Ironaut can't read its format");
		expect(await person.canPress('Update workout')).toBe(false);
		await person.open('/workouts');
		await person.tapLink('Update Push');
		await person.sees(`Add ${CURL}, 1 set`);
		await person.sees("this version of Ironaut can't read its format");
	});

	test('a waiting proposal is warned about', async () => {
		await startPush();
		await addCurl();
		await importSetup({ ...defaultSetup, name: 'Proposed' });

		await person.open('/workout');
		await finishAndOpenOffer('Update Push');

		await person.sees('A change is waiting for you on Setup');
		await person.sees("It can't be accepted after you save.");
		expect(await person.canPress('Update workout')).toBe(true);
	});
});

test('a new workout needs a name', async () => {
	await person.open('/workouts');
	await person.tapButton('Start empty workout');
	await addExercise(BENCH);
	await giveStartingWeight(BENCH, '60');
	await tick(`${BENCH}, set 1`);

	await finishAndOpenOffer('Save as a new workout');

	await person.sees('Save as a new workout?');
	await person.tapButton('Save workout');
	await person.sees('Give the workout a name.');
	expect((await person.readCurrentSetup()).revision).toBe(1);
});
