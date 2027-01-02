import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
import type { SetupExport } from '#lib/setup/index.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// Today: choosing a workout, its targets, and what shows beside them, with and without a connection.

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

const readName = () => person.readText('main h1');
const readChosen = () => person.readText('main button[aria-pressed="true"]');

/** Does one set of the bench press in Push, which gives it a target and a last result. */
async function doPush() {
	await person.useOneSetScreen();
	await person.startWorkout('Push', '60');
	await person.logSet(60, 8);
	await person.finishEarly();
}

async function reopenOffline() {
	await person.canWorkOffline();
	server.connection.goDown();
	await person.closeApp();
	await person.reopenApp();
	await person.sees("There's no connection.");
}

test('another workout can be chosen, which starts nothing until Start is pressed', async () => {
	await person.useOneSetScreen();
	expect(await readName()).toBe('Push');
	expect(await readChosen()).toBe('Push');
	await person.sees('Not done yet');

	await person.tapButton('Legs');

	await person.sees('Out of order, which is fine');
	expect(await readName()).toBe('Legs');
	expect(await readChosen()).toBe('Legs');
	expect(await person.readText('main ol li:first-child')).toContain('Barbell Squat');
	expect(await person.readScreen()).not.toContain('Continue workout');

	await person.tapStart('Legs');
	await person.open('/');
	await person.sees('In progress');
	expect(await readName()).toBe('Legs');
	const screen = await person.readScreen();
	expect(screen).toContain('Continue workout');
	expect(screen).not.toMatch(new RegExp("Start an empty workout|Start Push|Today's targets"));
});

const CAPTION = 'main .hero .load-picture p';
const FIRST_TARGET = 'main ol li:first-child .type-list-target';

test('the load is the first exercise’s at its target, and follows the choice of workout', async () => {
	await doPush();
	await person.open('/');
	await person.tapButton('Legs');
	await person.tapStart('Legs');
	await person.logSet(90, 5);
	await person.finishEarly();

	await person.tapButton('Push');
	expect(await person.readText(CAPTION)).toBe('Barbell Bench Press first, 20 each side');
	expect(await person.readText(FIRST_TARGET)).toMatch(/60 × /);

	await person.tapButton('Legs');
	expect(await person.readText(CAPTION)).toBe('Barbell Squat first, 25 + 10 each side');
	expect(await person.readText(FIRST_TARGET)).toMatch(/90 × /);

	// Nothing has been done in Pull, so there's no target weight to draw.
	await person.tapButton('Pull');
	await person.sees('Needs a starting weight');
	expect(await person.readText('main .hero .load-picture')).toBeNull();
});

test('the targets and past workouts are the same without a connection', async () => {
	await doPush();
	await person.useDesktop();
	await person.open('/');
	const readShown = async () => {
		await person.tapButton('Push');
		await person.sees("Today's targets");
		return {
			hero: await person.readText('main .hero'),
			targets: await person.readText('main .main > section.card'),
			side: await person.readText('main .today > :last-child')
		};
	};
	const online = await readShown();
	expect(await person.readText('main ol li:first-child')).toMatch(
		new RegExp('Barbell Bench Press.*×.*last\\s*60 × 8', 's')
	);
	expect(await person.readScreen()).toContain('Last week');
	expect(online.hero).toContain('Barbell Bench Press first, 20 each side');
	expect(online.side).toMatch(new RegExp('Recent workouts\\s+Push'));

	await reopenOffline();

	expect(await readShown()).toEqual(online);
});

test('last week and recent workouts are only on a desktop', async () => {
	await doPush();
	await person.open('/');
	await person.sees("Today's targets");
	expect(await person.readScreen()).not.toMatch(new RegExp('Last week|Recent workouts'));
});

test('on a wide desktop the hero runs across both columns, to the edges of the page', async () => {
	await person.useDesktop();
	await person.open('/');
	await person.sees("Today's targets");

	const hero = await person.readBox('main .hero');
	const sidebar = await person.readBox('.sidebar');
	expect(hero).toMatchObject({ top: 0, left: sidebar.right, right: 1280 });
	const targets = await person.readBox('main .main');
	const side = await person.readBox('main .side');
	expect(targets.top).toBeGreaterThan(hero.bottom);
	expect(side.top).toBe(targets.top);
	expect(side.left).toBeGreaterThan(targets.right);

	await person.resize(900, 800);
	expect((await person.readBox('main .side')).top).toBeGreaterThan(
		(await person.readBox('main .main')).bottom
	);
});

test('on a wide desktop, a load in words alone goes under the name and moves nothing', async () => {
	const { days } = defaultSetup.programme;
	const [first, ...rest] = days.pull.exercises;
	const pull = { ...days.pull, exercises: [{ ...first, exercise: 'pull-up' }, ...rest] };
	const path = join(filesFolder, 'setup.json');
	const file: SetupExport = {
		format: 'ironaut-export/1',
		setup: {
			...defaultSetup,
			programme: { ...defaultSetup.programme, days: { ...days, pull } }
		},
		exercises: []
	};
	writeFileSync(path, JSON.stringify(file));
	await person.importSetup(path);
	await person.acceptProposal();
	await doPush();
	await person.useDesktop();
	await person.open('/');

	await person.tapButton('Push');
	await person.sees('Barbell Bench Press first, 20 each side');
	const nameBesidePicture = await person.readBox('main h1');
	expect((await person.readBox('main .hero .barbell')).left).toBeGreaterThan(
		nameBesidePicture.right
	);

	await person.tapButton('Pull');
	await person.sees('first, bodyweight');
	const nameAboveWords = await person.readBox('main h1');
	const words = await person.readBox(CAPTION);
	expect(nameAboveWords.top).toBe(nameBesidePicture.top);
	expect(words.left).toBe(nameAboveWords.left);
	expect(words.top).toBeGreaterThanOrEqual(nameAboveWords.bottom);
	expect((await person.readBox('main .hero .last-done')).top).toBeGreaterThanOrEqual(words.bottom);

	// Nothing has been done in Legs, so it has no load at all.
	await person.tapButton('Legs');
	await person.sees('Needs a starting weight');
	expect(await person.readText('main .hero .load-picture')).toBeNull();
	expect((await person.readBox('main h1')).top).toBe(nameBesidePicture.top);
});

test('a banner leads to a waiting change, and is left out without a connection', async () => {
	await person.open('/');
	await person.sees("Today's targets");
	expect(await person.readScreen()).not.toContain('A change to your setup is waiting');

	const path = join(filesFolder, 'setup.json');
	const setup = { ...defaultSetup, name: 'Another' };
	const file: SetupExport = { format: 'ironaut-export/1', setup, exercises: [] };
	writeFileSync(path, JSON.stringify(file));
	await person.importSetup(path);

	await person.open('/');
	await person.tapLink('A change to your setup is waiting');
	await vi.waitFor(async () => expect(await readName()).toBe('Setup'));

	await person.open('/');
	await person.sees('A change to your setup is waiting');
	await reopenOffline();
	await person.sees("Today's targets");
	expect(await person.readScreen()).not.toContain('A change to your setup is waiting');
});

test.each(['with', 'without'])(
	'an empty workout starts from Today %s a connection',
	async (how) => {
		await person.open('/');
		if (how === 'without') await reopenOffline();

		await person.tapButton('Start an empty workout');

		await person.sees('Add exercise');
		expect(await person.readExerciseNames()).toEqual([]);
	}
);
