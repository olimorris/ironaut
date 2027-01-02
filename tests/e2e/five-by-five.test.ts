import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { fiveByFiveExampleSetup, type SetupExport } from '#lib/setup/index.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// "The same app runs a 5x5 programme with a different screen and no code changes."

let server: Server;
let person: Person;
let filesFolder: string;

beforeAll(async () => {
	filesFolder = mkdtempSync(join(tmpdir(), 'ironaut-e2e-files-'));
	server = await startServer();
	person = await Person.signUp(server, {
		username: 'Ann',
		email: 'ann@example.org',
		password: 'correct horse battery'
	});
});

afterAll(async () => {
	await person?.close();
	await server?.stop();
	rmSync(filesFolder, { recursive: true, force: true });
});

async function switchToFiveByFive() {
	const file: SetupExport = {
		format: 'ironaut-export/1',
		setup: {
			...fiveByFiveExampleSetup,
			screens: { ...fiveByFiveExampleSetup.screens, workoutStyle: 'one-set' }
		},
		exercises: []
	};
	const path = join(filesFolder, 'five-by-five.json');
	writeFileSync(path, JSON.stringify(file));
	await person.importSetup(path);
	await person.acceptProposal();
}

/** Does one set of the open workout, to get past the starting weight, and reads the next screen. */
async function readLayoutAfterFirstSet() {
	const firstSet = await person.logSet(60, 5);
	const parts = await person.readWorkoutLayout();
	const repsHeight = parts.find(({ firstLine }) => firstLine === 'Reps')!.height;
	const weightHeight = parts.find(({ firstLine }) => firstLine === 'Weight')!.height;
	return { firstSet, order: parts.map(({ firstLine }) => firstLine), repsHeight, weightHeight };
}

// One server runs throughout, so both setups use the same build.
test('the running app switches to 5x5, with its own screen, days and rules', async () => {
	await person.useOneSetScreen();
	await person.addEquipment({ name: 'Barbell', type: 'barbell', weightsKg: [20, 60, 62.5, 65] });
	await person.open('/');
	await person.tapStart('Push');
	const defaultScreen = await readLayoutAfterFirstSet();
	expect(defaultScreen.order).toEqual([
		'60 kg x 6',
		'Last time',
		'Warm-up sets (3)',
		'60 kg for 6. Finish with a rep or two still in you.',
		'Weight',
		'Reps',
		'Rest',
		'Up next',
		'Done'
	]);
	expect(await person.findControlsBehindBottomBar()).toEqual([]);
	await person.finishEarly();

	await switchToFiveByFive();
	await person.open('/');
	await person.tapStart('Workout A');
	const fiveByFiveScreen = await readLayoutAfterFirstSet();
	expect(fiveByFiveScreen.order).toEqual([
		'Weight',
		'Reps',
		'Done',
		'Rest',
		'Last time',
		'Warm-up sets (3)',
		'Up next'
	]);
	// 5x5 asks for a large weight stepper, and the default for a medium one. Both have large reps.
	expect(fiveByFiveScreen.weightHeight).toBeGreaterThan(defaultScreen.weightHeight);
	expect(fiveByFiveScreen.repsHeight).toBe(defaultScreen.repsHeight);

	const otherSets = await person.logRestOfWorkout(60, () => 5);
	const logged = [fiveByFiveScreen.firstSet, ...otherSets];
	const setsOf = (exercise: string) => Array(5).fill({ exercise, weightKg: 60, fullReps: 5 });
	expect(logged).toEqual([
		...setsOf('Barbell Squat'),
		...setsOf('Barbell Bench Press'),
		...setsOf('Barbell Row')
	]);
	await person.hasNothingWaiting();
	const workouts = await person.readWorkoutsOnServer();
	expect(workouts).toMatchObject([
		{ setupDay: 'push', sets: [defaultScreen.firstSet] },
		{ setupDay: 'a', sets: logged }
	]);

	// Every squat reached 5 reps, so the next workout moves up to the next weight on the bar.
	await person.tapStart('Workout B');
	await person.sees('Barbell Squat');
	expect(await person.readWeight()).toBe('62.5');
});
