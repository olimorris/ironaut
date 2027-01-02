import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { Person, type LoggedSet } from './person.ts';
import { startServer, type Server } from './server.ts';

// On a wide page, the list of past workouts stays beside the opened one, so people can go straight
// from one workout to another.

const OPEN_IN_LIST = '.workouts a[aria-current="page"]';
const EDIT_PANEL = 'dialog[open] input[name="weight"]';

let server: Server;
let person: Person;
let pushSet: LoggedSet;
let pullSet: LoggedSet;

beforeAll(async () => {
	server = await startServer();
	person = await Person.signUp(server, {
		username: 'Ann',
		email: 'ann@example.org',
		password: 'correct horse battery'
	});
	await person.useOneSetScreen();
	pushSet = await doOneSet('Push');
	pullSet = await doOneSet('Pull');
	await person.hasNothingWaiting();
	await person.useDesktop();
});

afterAll(async () => {
	await person?.close();
	await server?.stop();
});

async function doOneSet(dayName: string) {
	await person.open('/');
	await person.tapStart(dayName);
	const logged = await person.logSet(20, 8);
	await person.finishEarly();
	return logged;
}

const editButton = ({ exercise }: LoggedSet) => `Edit set 1 of ${exercise}`;

/** Waits until this workout is the one that's open, with its row marked in the list beside it. */
async function seesOpened(dayName: string, set: LoggedSet) {
	await vi.waitFor(
		async () => {
			expect(await person.readText('.detail h1')).toBe(dayName);
			expect(await person.readText(OPEN_IN_LIST)).toContain(dayName);
			expect(await person.readUsableButtons()).toContain(editButton(set));
		},
		{ timeout: 20_000, interval: 50 }
	);
}

test('the list stays beside an opened workout, whose row is marked', async () => {
	await person.open('/history');
	await person.sees('Pick a workout to see its sets.');

	await person.tapLink('Push');
	await seesOpened('Push', pushSet);
	expect(await person.isInView(OPEN_IN_LIST)).toBe(true);

	await person.tapLink('Pull');
	await seesOpened('Pull', pullSet);
	expect(await person.isInView(OPEN_IN_LIST)).toBe(true);
});

test("opening another workout leaves behind the last one's undo", async () => {
	await person.open('/history');
	await person.tapLink('Push');
	await person.tapButton(editButton(pushSet));
	await person.retype('Full reps', '9');
	await person.tapButton('Save');
	await person.sees('Set saved');

	await person.tapLink('Pull');
	await seesOpened('Pull', pullSet);
	expect(await person.readScreen()).not.toContain('Set saved');
});

test("going back to another workout closes the last one's edit panel", async () => {
	await person.open('/history');
	await person.tapLink('Push');
	await seesOpened('Push', pushSet);
	await person.tapLink('Pull');
	await seesOpened('Pull', pullSet);
	await person.tapButton(editButton(pullSet));
	await person.retype('Full reps', '12');

	await person.goBack();
	await seesOpened('Push', pushSet);
	expect(await person.readText(EDIT_PANEL)).toBeNull();
});
