import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { findExercise } from '#lib/exercises/index.ts';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
import type { SetupExport } from '#lib/setup/index.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// People change their own program by hand from the Workouts section.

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

const WAITING = 'A change is waiting for you on Setup';
const IN_PROGRESS = 'A workout is in progress on this device';
const LEAVE_QUESTION = 'Leave without saving? Your changes will be lost.';

async function openWorkouts() {
	await person.open('/workouts');
	await person.sees('Next workout');
}

/** From the Workouts page that's already open. */
async function preview(name: string) {
	await person.tap(`ul.workouts li button::-p-text(${name})`);
	await person.sees('Remove workout');
}

async function edit(name: string) {
	await openWorkouts();
	await preview(name);
	await person.tap('dialog[open] a::-p-text(Edit)');
	await person.sees('Edit workout');
}

async function addExercise(name: string) {
	await person.tapButton('Add exercise');
	await person.typeInto('dialog[open] input[type="search"]', name);
	await person.tap(`dialog[open] li button::-p-text(${name})`);
	await person.sees(`Go to failure`);
}

const tapSave = () => person.tapButton('Save');

/** Puts a proposal up for approval, as importing a setup does. */
async function proposeChange() {
	const path = join(filesFolder, 'setup.json');
	const setup = { ...defaultSetup, name: 'Proposed' };
	const file: SetupExport = { format: 'ironaut-export/1', setup, exercises: [] };
	writeFileSync(path, JSON.stringify(file));
	await person.importSetup(path);
}

test('a workout can be added, edited, started and the edit undone', async () => {
	// Revision 2.
	await person.useOneSetScreen();
	await openWorkouts();
	await person.tap('main a::-p-text(Add workout)');
	await person.sees('New workout');
	await person.sees('An AI app you connect can change the rules for adding weight');
	await person.typeInto('input[type="text"]', 'Arms');
	await addExercise('Barbell Curl');
	expect((await person.readCurrentSetup()).revision).toBe(2);
	await tapSave();
	await person.sees('Saved Arms');

	const added = await person.readCurrentSetup();
	expect(added.revision).toBe(3);
	expect(added.setup.programme.rotation).toEqual(['push', 'pull', 'legs', 'arms']);
	expect(added.setup.programme.days.push).toEqual(defaultSetup.programme.days.push);

	await edit('Arms');
	expect(await person.readNamedField('Sets of Barbell Curl')).toBe('3');
	await person.retype('Sets of Barbell Curl', '4');
	await tapSave();
	await person.sees('Saved Arms');
	expect((await person.readCurrentSetup()).revision).toBe(4);

	await openWorkouts();
	await preview('Arms');
	await person.tapButton('Start Arms');
	await person.sees('Set 1 of 4');

	// The message with Undo goes after a few seconds, so this restores the earlier version.
	await person.open('/setups');
	await person.tap('form[action="?/restore"] button');
	await person.sees('Restored.');
	expect((await person.readCurrentSetup()).setup).toEqual(added.setup);

	await person.open('/workout');
	await person.sees('Set 1 of 4');
});

test('editing keeps what was not edited, and Undo puts the setup back', async () => {
	await edit('Push');
	await person.retype('Name', 'Chest');
	await person.retype('Fewest reps of Barbell Bench Press', '4');
	await person.tap('input[aria-label="Go to failure: Barbell Bench Press"]');
	await tapSave();
	await person.sees('Saved Chest');

	const { days } = (await person.readCurrentSetup()).setup.programme;
	const [bench, ...others] = defaultSetup.programme.days.push.exercises;
	expect(days.push.name).toBe('Chest');
	expect(days.push.exercises).toEqual([
		{ ...bench, repRange: [4, bench.repRange[1]], toFailure: true },
		...others
	]);

	await person.tapButton('Undo');
	await person.sees('Restored the setup you had before');
	expect((await person.readCurrentSetup()).setup).toEqual(defaultSetup);
});

test('what cannot be saved is explained, and what was typed stays', async () => {
	await edit('Push');
	await person.retype('Name', ' ');
	await person.retype('Sets of Barbell Bench Press', '2.5');
	await person.retype('Fewest reps of Barbell Bench Press', '12');
	await tapSave();

	await person.sees('Give the workout a name.');
	await person.sees('Barbell Bench Press: sets must be a whole number of 1 or more.');
	await person.sees("Barbell Bench Press: the fewest reps can't be more than the most reps.");
	expect(await person.readNamedField('Sets of Barbell Bench Press')).toBe('2.5');
	expect((await person.readCurrentSetup()).revision).toBe(1);
});

test('workouts and exercises can be reordered with the keyboard', async () => {
	await openWorkouts();
	await person.tap('main a::-p-text(Change order)');
	await person.focusButton('Move Push down');
	await person.pressKey('Enter');
	await person.sees('Workouts come round');
	expect(await person.readFocusedName()).toBe('Move Push down');
	await person.pressKey('Enter');
	// It's now last, so the focus goes to the button that still works.
	await expect.poll(() => person.readFocusedName()).toBe('Move Push up');
	expect((await person.readCurrentSetup()).revision).toBe(1);
	await tapSave();
	await person.sees('Saved the order');
	expect((await person.readCurrentSetup()).setup.programme.rotation).toEqual([
		'pull',
		'legs',
		'push'
	]);

	await edit('Push');
	await person.focusButton('Move Barbell Bench Press down');
	await person.pressKey('Enter');
	await expect.poll(() => person.readFocusedName()).toBe('Move Barbell Bench Press down');
	await tapSave();
	await person.sees('Saved Push');
	const [first, second] = defaultSetup.programme.days.push.exercises;
	const saved = (await person.readCurrentSetup()).setup.programme.days.push.exercises;
	expect(saved.slice(0, 2)).toEqual([second, first]);
});

const openExtras = (name: string) => person.tapButton(`Note, rest and superset: ${name}`);

test('a note, rest times and a superset show in the preview, offline too, and undo', async () => {
	await edit('Push');
	await openExtras('Barbell Bench Press');
	await person.sees("Left empty, your setup's rest timer is used");
	await person.retype('Note for Barbell Bench Press', 'Seat height 5');
	await person.retype('Rest in seconds: Barbell Bench Press', '90');
	await person.sees('1:30');
	await person.tapButton('Superset with next: Barbell Bench Press');
	await person.sees('Superset with Barbell Bench Press');
	// Closing it leaves a summary.
	await openExtras('Barbell Bench Press');
	await person.sees('Rest 1:30');
	await person.sees('Note: Seat height 5');
	expect((await person.readCurrentSetup()).revision).toBe(1);
	await tapSave();
	await person.sees('Saved Push');

	const saved = await person.readCurrentSetup();
	const [first, second] = saved.setup.programme.days.push.exercises;
	expect(saved.revision).toBe(2);
	expect(first).toMatchObject({ note: 'Seat height 5', restSeconds: 90 });
	expect(first.superset).toBeDefined();
	expect(second.superset).toBe(first.superset);

	const seesAllThree = async () => {
		await person.sees('Superset with Barbell Bench Press');
		await person.sees('Rest 1:30');
		await person.sees('Note: Seat height 5');
	};
	await openWorkouts();
	await preview('Push');
	await seesAllThree();

	await person.canWorkOffline();
	server.connection.goDown();
	await person.open('/workouts');
	await person.tap('ul.workouts li button::-p-text(Push)');
	await seesAllThree();

	// An open preview stops the page opening again once the connection is back.
	await person.tapButton('Close');
	await person.waitForReopening(() => server.connection.comeBack());
	await person.open('/setups');
	await person.tap('form[action="?/restore"] button');
	await person.sees('Restored.');
	expect((await person.readCurrentSetup()).setup).toEqual(defaultSetup);
});

test('a rest time for each set is typed with a number keypad, and a wrong one stops the save', async () => {
	await edit('Push');
	await openExtras('Barbell Bench Press');
	await person.tap('input[aria-label="A different rest time for each set: Barbell Bench Press"]');
	await person.retype('Rest in seconds after set 1: Barbell Bench Press', '1:30');
	await tapSave();
	await person.sees('Barbell Bench Press: rest times must be whole numbers of seconds');
	expect(await person.readNamedField('Rest in seconds after set 1: Barbell Bench Press')).toBe(
		'1:30'
	);
	expect((await person.readCurrentSetup()).revision).toBe(1);
});

test('exercises can be grouped and moved with the keyboard', async () => {
	const names = defaultSetup.programme.days.push.exercises.map(
		({ exercise }) => findExercise(exercise)!.name
	);
	const [first, second, third] = names;
	const count = names.length;
	const press = async (button: string) => {
		await person.focusButton(button);
		await person.pressKey('Enter');
	};
	const focused = () => expect.poll(() => person.readFocusedName());

	await edit('Push');
	await press(`Note, rest and superset: ${first}`);
	await press(`Superset with next: ${first}`);
	await focused().toBe(`Take out of superset: ${first}`);
	await person.sees(`${first} is in a superset with ${second}, at 1 of ${count}`);

	// Past the whole superset in one press.
	await press(`Move ${third} up`);
	await person.sees(`${third} moved to 1 of ${count}`);
	await focused().toBe(`Move ${third} down`);

	// Within it, only the order changes.
	await press(`Move ${second} up`);
	await person.sees(`${second} moved to 2 of ${count} in its superset`);

	// Out of the top of it takes it out, where it is.
	await press(`Move ${second} up`);
	await person.sees(`${second} is out of its superset, at 2 of ${count}`);

	await press(`Superset with next: ${first}`);
	await press(`Take out of superset: ${first}`);
	await person.sees(`${first} is out of its superset, at 3 of ${count}`);
	await focused().toBe(`Superset with next: ${first}`);
});

test('removing asks first, can be undone, and the last workout stays', async () => {
	await openWorkouts();
	for (const name of ['Push', 'Pull']) {
		await preview(name);
		await person.tapButton('Remove workout');
		await person.sees('Past workouts stay in History.');
		await person.tapButton(`Remove ${name}`);
		await person.sees(`Removed ${name}`);
	}

	await preview('Legs');
	await person.sees('Legs is the only workout in your rotation.');
	expect(await person.canPress('Remove workout')).toBe(false);
	await person.tapButton('Close');

	await person.tapButton('Undo');
	await person.sees('Restored the setup you had before');
	expect((await person.readCurrentSetup()).setup.programme.rotation).toEqual(['pull', 'legs']);
});

test('leaving with unsaved changes asks first, and staying keeps them', async () => {
	await openWorkouts();
	await preview('Push');
	await person.tap('dialog[open] a::-p-text(Edit)');
	await person.sees('Edit workout');
	// Nothing has changed, so leaving doesn't ask.
	expect(await person.answerQuestions(true, () => person.goBack())).toEqual([]);
	await person.sees('Next workout');

	await preview('Push');
	await person.tap('dialog[open] a::-p-text(Edit)');
	await person.retype('Name', 'Chest');

	const ways = [
		() => person.tap('::-p-aria([name="History"][role="link"])'),
		() => person.tap('main a[aria-label="Back to Workouts"]'),
		() => person.goBack()
	];
	for (const leave of ways) {
		expect(await person.answerQuestions(true, leave)).toEqual([LEAVE_QUESTION]);
		expect(await person.readNamedField('Name')).toBe('Chest');
	}
	expect(await person.answerQuestions(true, () => person.closePage())).toHaveLength(1);
	expect(await person.readNamedField('Name')).toBe('Chest');

	expect(await person.answerQuestions(false, () => person.goBack())).toEqual([LEAVE_QUESTION]);
	await person.sees('Next workout');
	expect((await person.readCurrentSetup()).revision).toBe(1);
});

test('saving and removing warn about a waiting change and a workout in progress', async () => {
	await person.useOneSetScreen();
	await proposeChange();
	await person.startWorkout('Push', '40');

	await edit('Pull');
	await person.sees(WAITING);
	await person.sees(IN_PROGRESS);

	await openWorkouts();
	await person.tap('main a::-p-text(Change order)');
	await person.sees(WAITING);
	await person.sees(IN_PROGRESS);

	await openWorkouts();
	await person.tap('ul.workouts li button::-p-text(Pull)');
	await person.tapButton('Remove workout');
	await person.sees("can't be accepted afterwards");
	await person.sees('keeps the version it started with');
});

test('nothing can be changed while a save is sending', async () => {
	await edit('Push');
	await person.retype('Name', 'Chest');
	const held = server.connection.holdNextReply('POST', '/workouts?/save');
	await tapSave();
	const release = await held;

	expect(await person.canPress('Saving')).toBe(false);
	await person.typeMore(' and arms');
	expect(await person.canFocus('input[type="text"]')).toBe(false);
	release();

	await person.sees('Saved Chest');
	expect((await person.readCurrentSetup()).setup.programme.days.push.name).toBe('Chest');

	// The same goes for the order.
	await person.tap('main a::-p-text(Change order)');
	await person.tapButton('Move Chest down');
	const heldOrder = server.connection.holdNextReply('POST', '/workouts?/save');
	await tapSave();
	const releaseOrder = await heldOrder;
	expect(await person.canFocus('button[aria-label="Move Chest down"]')).toBe(false);
	releaseOrder();
	await person.sees('Saved the order');
});

test('a setup changed elsewhere is not overwritten', async () => {
	await edit('Push');
	await person.retype('Name', 'Mine');
	await person.inAnotherTab(async () => {
		await edit('Pull');
		await person.retype('Name', 'Theirs');
		await tapSave();
		await person.sees('Saved Theirs');
	});

	await tapSave();

	await person.sees('Not saved, because your setup has changed since you opened it.');
	expect(await person.readNamedField('Name')).toBe('Mine');
	const { revision, setup } = await person.readCurrentSetup();
	expect(revision).toBe(2);
	expect(setup.programme.days.push.name).toBe('Push');
});

describe('without a connection', () => {
	test('keeps what was typed, and saves once the connection is back', async () => {
		await edit('Push');
		await person.retype('Name', 'Chest');

		await person.loseConnection(server);
		await person.sees('Editing needs a connection.');
		expect(await person.canPress('Save')).toBe(false);

		server.connection.comeBack();
		await expect.poll(() => person.canPress('Save'), { timeout: 20_000 }).toBe(true);
		expect(await person.readNamedField('Name')).toBe('Chest');
		await tapSave();
		await person.sees('Saved Chest');
	});

	test('keeps what was typed if the connection returns and drops again straight away', async () => {
		await edit('Push');
		await person.retype('Name', 'Chest');
		await person.markPage();
		await person.loseConnection(server);

		// Loading the page again in the background would fail, and an error page would replace the editor.
		const requestsBefore = server.connection.requests.length;
		void server.connection.loseNextReply('GET', /__data\.json/);
		server.connection.comeBack();
		// The app downloads this after it has chosen whether to load the page again.
		const requestsSince = () =>
			server.connection.requests.slice(requestsBefore).map(({ path }) => path);
		await expect.poll(requestsSince, { timeout: 20_000 }).toContain('/api/v1/offline');
		await person.loseConnection(server);

		expect(await person.readNamedField('Name')).toBe('Chest');
		expect(await person.isPageStillMarked()).toBe(true);
		server.connection.comeBack();
		await expect.poll(() => person.canPress('Save'), { timeout: 20_000 }).toBe(true);
	});

	test('keeps what was typed when a save fails to send', async () => {
		await edit('Push');
		await person.retype('Name', 'Chest');

		// The phone hasn't noticed yet, so Save can still be pressed.
		server.connection.goDown();
		await tapSave();
		await person.sees("Ironaut didn't answer, so your change may not have been saved.");
		expect(await person.readNamedField('Name')).toBe('Chest');

		server.connection.comeBack();
		await tapSave();
		await person.sees('Saved Chest');
	});

	test('a save whose reply is lost says that it may not have been saved', async () => {
		await edit('Push');
		await person.retype('Name', 'Chest');
		const lost = server.connection.loseNextReply('POST', '/workouts?/save');
		await tapSave();
		await lost;

		await person.sees("Ironaut didn't answer, so your change may not have been saved.");
		expect(await person.readScreen()).not.toContain('Not saved');
		expect(await person.readNamedField('Name')).toBe('Chest');
	});

	test('the message about a save says that Undo needs a connection', async () => {
		await edit('Push');
		await person.retype('Name', 'Chest');
		await tapSave();
		await person.sees('Saved Chest');
		await person.loseConnection(server);
		await person.sees('Saved Chest. Undo needs a connection');
		server.connection.comeBack();
	});

	test('removing cannot be used', async () => {
		await openWorkouts();
		await preview('Push');
		await person.loseConnection(server);

		expect(await person.canPress('Remove workout')).toBe(false);
		expect(await person.canPress('Edit')).toBe(false);
		server.connection.comeBack();
	});

	test('opening the editor offline says that editing workouts needs a connection', async () => {
		await person.canWorkOffline();
		server.connection.goDown();

		await person.open('/workouts/edit?workout=push');

		await person.sees('Editing your workouts needs a connection.');
		expect(await person.readScreen()).not.toContain('do a workout');
	});
});
