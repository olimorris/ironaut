import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ALL_DUO_POSITIONS } from './duo.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// Someone moving from Strong brings their workouts with them. All the data here is made up.

const HEADINGS =
	'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE';
const PREVIEW = '/settings/import?/preview';
const IMPORT = '/settings/import?/import';
const TWO_MEGABYTES = 2 * 1024 * 1024;

const row = (date: string, exercise: string, setOrder: number, weight: number, notes = '') =>
	`${date} 10:00:00,Push,1h,${exercise},${setOrder},${weight},5,0,0,${notes},,`;

const EXPORT = [
	row('2026-01-05', 'Bench Press (Barbell)', 1, 60),
	row('2026-01-05', 'Zercher Carry', 1, 40),
	row('2026-01-05', 'Log Press (Barbell)', 1, 50),
	row('2026-01-07', 'Sled Push', 1, 80),
	row('2026-01-07', 'Bench Press (Barbell)', 1, 62.5)
];
const NEWER_EXPORT = [...EXPORT, row('2026-02-02', 'Log Press (Barbell)', 1, 55)];

let filesFolder: string;

beforeAll(() => {
	filesFolder = mkdtempSync(join(tmpdir(), 'ironaut-e2e-strong-'));
});

afterAll(() => rmSync(filesFolder, { recursive: true, force: true }));

function writeExport(name: string, rows: string[]) {
	const path = join(filesFolder, name);
	writeFileSync(path, [HEADINGS, ...rows].join('\n'));
	return path;
}

const signUp = (server: Server) =>
	Person.signUp(server, {
		username: 'Ann',
		email: 'ann@example.org',
		password: 'correct horse battery'
	});

async function openImport(person: Person) {
	await person.open('/settings');
	await person.tapLink('Import from Strong');
	await person.sees('File exported from Strong');
}

async function readFile(person: Person, path: string) {
	await person.chooseFile(path);
	await person.tapButton('Continue');
}

const pick = async (person: Person, strongName: string, exercise: string) => {
	await person.tapButton(strongName);
	await person.typeInto('dialog[open] input[type="search"]', exercise);
	await person.tap(`dialog[open] li button::-p-text(${exercise})`);
};

const chooseFor = (name: string) => `Choose an exercise for ${name}`;
const changeFor = (name: string) => `Change the exercise for ${name}`;

async function leaveOut(person: Person, name: string) {
	await person.tapButton(chooseFor(name));
	await person.tapButton('Leave it out');
}

describe('importing from Strong', () => {
	let server: Server;
	let person: Person;

	beforeAll(async () => {
		server = await startServer({ BODY_SIZE_LIMIT: '2M' });
		person = await signUp(server);
	});

	afterAll(async () => {
		await person?.close();
		await server?.stop();
	});

	const countOnServer = async () => (await person.readWorkoutsOnServer()).length;

	test('a file that is not from Strong says so, and another can be chosen', async () => {
		await openImport(person);
		const path = join(filesFolder, 'people.csv');
		writeFileSync(path, 'name,age\nAnn,40');

		await readFile(person, path);

		await person.sees("This isn't a Strong export");
		await person.sees('export your data again');
		expect(await countOnServer()).toBe(0);
	});

	test('a match is changed, each unmatched name is settled, and the workouts arrive', async () => {
		await readFile(person, writeExport('strong.csv', EXPORT));

		await person.sees('Decide what to do with 3 exercise names before going on.');
		const screen = await person.readScreen();
		expect(screen.indexOf('Zercher Carry')).toBeLessThan(screen.indexOf('Bench Press (Barbell)'));

		await pick(person, changeFor('Bench Press (Barbell)'), 'Incline Barbell Bench Press');
		await pick(person, chooseFor('Zercher Carry'), 'Dumbbell Fly');
		await person.tapButton(chooseFor('Log Press (Barbell)'));
		await person.tapButton('Add as a new exercise');
		await person.tap('dialog[open] input[name="mainMuscles"][value="chest"]');
		await person.tapButton('Use this new exercise');
		await leaveOut(person, 'Sled Push');

		server.connection.goDown();
		await person.tapButton('Continue');
		await person.sees("Ironaut couldn't be reached");
		server.connection.comeBack();
		await person.sees('New exercise: Log Press (Barbell)');
		await person.tapButton('Continue');

		await person.sees('2 workouts and 4 sets will be added');
		await person.sees('From 5 Jan 2026 to 7 Jan 2026');
		await person.sees('Sled Push: 1 set, because you chose to leave it out');
		// Nothing is stored yet, not even the new exercise.
		expect(await countOnServer()).toBe(0);
		await person.open('/exercises');
		expect(await person.readScreen()).not.toContain('Log Press');

		// Leaving the page lost the choices, so they're made again.
		await openImport(person);
		await readFile(person, join(filesFolder, 'strong.csv'));
		await pick(person, changeFor('Bench Press (Barbell)'), 'Incline Barbell Bench Press');
		await pick(person, chooseFor('Zercher Carry'), 'Dumbbell Fly');
		await person.tapButton(chooseFor('Log Press (Barbell)'));
		await person.tapButton('Add as a new exercise');
		await person.tap('dialog[open] input[name="mainMuscles"][value="chest"]');
		await person.tapButton('Use this new exercise');
		await leaveOut(person, 'Sled Push');
		await person.tapButton('Continue');
		await person.sees('2 workouts and 4 sets will be added');
		await person.tapButton('Import');

		await person.sees('Added 2 workouts and 4 sets');
		await person.tapLink('See History');
		await person.sees('Incline Barbell Bench Press');
		await person.sees('Log Press (Barbell)');
		expect(await countOnServer()).toBe(2);
	});

	test('a newer export adds only what is new, even if the first reply is lost', async () => {
		await openImport(person);
		await readFile(person, writeExport('newer.csv', NEWER_EXPORT));

		await person.sees('Decide what to do with 2 exercise names');
		await leaveOut(person, 'Zercher Carry');
		await leaveOut(person, 'Sled Push');
		await person.tapButton('Continue');
		await person.sees('1 workout and 1 set will be added');
		await person.sees('2 workouts are already in Ironaut');

		const lost = server.connection.loseNextReply('POST', IMPORT);
		await person.tapButton('Import');
		await lost;
		await person.sees("Trying again won't add anything twice.");
		await person.tapButton('Import');

		await person.sees('Nothing new was added');
		await person.sees('3 workouts from this file are already in Ironaut.');
		expect(await countOnServer()).toBe(3);
	});

	test('the same file again has nothing to add', async () => {
		await openImport(person);
		await readFile(person, join(filesFolder, 'newer.csv'));
		await leaveOut(person, 'Zercher Carry');
		await leaveOut(person, 'Sled Push');
		await person.tapButton('Continue');

		await person.sees("There's nothing to add");
		await person.sees('3 workouts are already in Ironaut');
	});

	test('nothing can be changed while the preview is on its way, so it matches the import', async () => {
		await openImport(person);
		const rows = [row('2026-03-02', 'Bench Press (Barbell)', 1, 65)];
		await readFile(person, writeExport('slow.csv', rows));
		await person.sees('Check which Ironaut exercise');
		expect(await person.readUsableButtons()).toEqual([
			changeFor('Bench Press (Barbell)'),
			'Continue',
			'Back'
		]);

		const held = server.connection.holdNextReply('POST', PREVIEW);
		await person.tapButton('Continue');
		const release = await held;
		// Without Back, the file and its unit can't be reached either.
		expect(await person.readUsableButtons()).toEqual([]);
		await person.tapButton('Back');
		await person.sees('Check which Ironaut exercise');
		release();

		await person.sees('1 workout and 1 set will be added');
		await person.sees('Weights are read as kg. The heaviest set in the file is 65 kg.');
		await person.tapButton('Import');
		await person.sees('Added 1 workout and 1 set');
		const sets = (await person.readWorkoutsOnServer()).flatMap(({ sets }) => sets);
		expect(sets.filter(({ weightKg }) => weightKg === 65)).toHaveLength(1);

		// Once a preview has arrived, going back lets them change the choices again.
		await openImport(person);
		await readFile(person, join(filesFolder, 'slow.csv'));
		await person.tapButton('Continue');
		await person.sees("There's nothing to add");
		await person.tapButton('Back');
		expect(await person.readUsableButtons()).toContain(changeFor('Bench Press (Barbell)'));
	});

	test('a file of years of workouts, over the request limit, is imported', async () => {
		const rows: string[] = [];
		for (let workout = 0; workout < 1500; workout++) {
			const date = new Date(Date.UTC(2015, 0, 1 + workout)).toISOString().slice(0, 10);
			for (let set = 0; set < 20; set++) {
				const exercise = set < 10 ? 'Bench Press (Barbell)' : 'Squat (Barbell)';
				rows.push(row(date, exercise, set + 1, 60, 'A made-up note to fill the file'));
			}
		}
		const path = writeExport('years.csv', rows);
		expect(statSync(path).size).toBeGreaterThan(TWO_MEGABYTES);

		await openImport(person);
		await readFile(person, path);
		await person.sees('Check which Ironaut exercise');
		// "Squat (Barbell)" has a match, so nothing is left to decide.
		await person.tapButton('Continue');
		await person.sees('1,500 workouts and 30,000 sets will be added');
		await person.tapButton('Import');

		await person.sees('Added 1,500 workouts and 30,000 sets');
	});

	test('a file that stays too big when compressed gets a clear message', async () => {
		const rows = Array.from({ length: 30_000 }, (_, set) =>
			row('2026-03-01', 'Bench Press (Barbell)', set + 1, 60, randomBytes(90).toString('base64'))
		);
		await openImport(person);
		await readFile(person, writeExport('noise.csv', rows));
		await person.sees('Check which Ironaut exercise');
		await person.tapButton('Continue');

		await person.sees('This file is too big to send to your Ironaut server.');
	});
});

describe('the import page on each screen', () => {
	let server: Server;
	let person: Person;

	beforeAll(async () => {
		// Without `BODY_SIZE_LIMIT`, so the server's own limit is the lower 512K.
		server = await startServer();
		person = await signUp(server);
		await person.useDuo();
	});

	afterAll(async () => {
		await person?.close();
		await server?.stop();
	});

	async function fitsEveryScreen() {
		for (const position of ALL_DUO_POSITIONS) {
			await person.holdDuo(position);
			expect(await person.findLayoutProblems(), position).toEqual([]);
		}
		await person.holdDuo('closed');
	}

	test('every step fits, and folding keeps the file and the choices', async () => {
		await openImport(person);
		await person.chooseFile(writeExport('duo.csv', EXPORT));
		await person.tap('input[value="lb"]');
		await fitsEveryScreen();
		await person.markPage();
		await person.tapButton('Continue');

		await leaveOut(person, 'Sled Push');
		await fitsEveryScreen();
		await person.sees('Left out');
		await person.tapButton(chooseFor('Zercher Carry'));
		await fitsEveryScreen();
		await person.tapButton('Add as a new exercise');
		await fitsEveryScreen();
		await person.tap('dialog[open] input[name="equipment"][value="dumbbell"]');
		await person.tap('dialog[open] input[name="mainMuscles"][value="abs"]');
		await person.tapButton('Use this new exercise');
		await leaveOut(person, 'Log Press (Barbell)');

		await person.tapButton('Continue');
		await person.sees('Weights are read as lb.');
		await fitsEveryScreen();
		await person.tapButton('Import');
		await person.sees('Added 2 workouts');
		await fitsEveryScreen();
		expect(await person.isPageStillMarked()).toBe(true);
	});

	test('it fits an ordinary phone and a desktop', async () => {
		await openImport(person);
		await readFile(person, join(filesFolder, 'duo.csv'));

		expect(await person.findLayoutProblemsAtSize(390, 844)).toEqual([]);
		expect(await person.findLayoutProblemsAtSize(1280, 800)).toEqual([]);
	});

	test("the server's own limit on a request gets the same clear message", async () => {
		// About 900K once compressed.
		const rows = Array.from({ length: 10_000 }, (_, set) =>
			row('2026-03-01', 'Bench Press (Barbell)', set + 1, 60, randomBytes(90).toString('base64'))
		);
		await openImport(person);
		await readFile(person, writeExport('over-512k.csv', rows));
		await person.sees('Check which Ironaut exercise');
		await person.tapButton('Continue');

		await person.sees('This file is too big to send to your Ironaut server.');
	});
});
