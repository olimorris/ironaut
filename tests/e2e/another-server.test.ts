import { afterAll, beforeAll, expect, test } from 'vitest';
import { Agent } from './agent.ts';
import { Person, type Account } from './person.ts';
import { startServer, type Server } from './server.ts';

// "An exported setup works on another server and contains no personal data."

const EXPORTER: Account = {
	username: 'Zelda-Exporter',
	email: 'zelda.private@example.org',
	password: 'marmalade tractor violin'
};
const KEY_NAME = 'Laptop in the attic';
const EQUIPMENT = { name: 'Rusty garage cable', type: 'cable', weightsKg: [41.73, 52.91, 63.37] };
const LOGGED_SET = { weightKg: 52.91, fullReps: 187, partialReps: 176, restPauseReps: 165 };
const WORKOUT_DATE = '2026-11-23';
const USED_EXERCISE = {
	name: 'Kneeling Meadows Pull',
	equipment: 'cable',
	mainMuscles: ['lats'],
	secondaryMuscles: ['biceps']
};
const UNUSED_EXERCISE = { ...USED_EXERCISE, name: 'Physio Shoulder Drill' };

let firstServer: Server;
let secondServer: Server;
let exporter: Person;
let importer: Person;
let exporterAgent: Agent;
let importerAgent: Agent;
let exporterKey: string;

beforeAll(async () => {
	[firstServer, secondServer] = await Promise.all([startServer(), startServer()]);
	exporter = await Person.signUp(firstServer, EXPORTER);
	importer = await Person.signUp(secondServer, {
		username: 'Ben',
		email: 'ben@example.org',
		password: 'correct horse battery'
	});
	exporterKey = await exporter.makeKey(KEY_NAME);
	exporterAgent = await Agent.connect(firstServer.origin, exporterKey);
	importerAgent = await Agent.connect(secondServer.origin, await importer.makeKey('Agent'));
});

afterAll(async () => {
	await exporterAgent?.close();
	await importerAgent?.close();
	await exporter?.close();
	await importer?.close();
	await firstServer?.stop();
	await secondServer?.stop();
});

const createExercise = (exercise: typeof USED_EXERCISE) =>
	exporterAgent.call<{ id: string }>('create_exercise', {
		requestId: crypto.randomUUID(),
		...exercise
	});

/** Makes a setup with a custom exercise live on the first server. Returns the exercise's ID. */
async function useCustomExercise() {
	const { id } = await createExercise(USED_EXERCISE);
	const { revision, setup } = await exporterAgent.currentSetup();
	const [firstDay] = setup.programme.rotation;
	setup.name = 'Shared plan';
	setup.screens.workoutStyle = 'one-set';
	setup.programme.days[firstDay].exercises[0].exercise = id;
	await exporterAgent.call('propose_change', {
		requestId: crypto.randomUUID(),
		baseRevision: revision,
		setup
	});
	await exporter.open('/setups');
	await exporter.acceptProposal();
	return id;
}

/** Gives the exporter some of each kind of private data. Returns the text that would give it away. */
async function addPrivateData(exerciseId: string): Promise<string[]> {
	const unused = await createExercise(UNUSED_EXERCISE);
	await exporter.addEquipment(EQUIPMENT);

	const { setup } = await exporterAgent.currentSetup();
	const equipmentId = await exporter.findEquipmentId(EQUIPMENT.name);
	const { sessionId } = await exporterAgent.call<{ sessionId: string }>('log_workout', {
		requestId: crypto.randomUUID(),
		date: WORKOUT_DATE,
		setupDay: setup.programme.rotation[0],
		exercises: [{ exercise: exerciseId, equipment: equipmentId, sets: [LOGGED_SET] }]
	});

	const numbers = [
		...EQUIPMENT.weightsKg,
		LOGGED_SET.fullReps,
		LOGGED_SET.partialReps,
		LOGGED_SET.restPauseReps
	];
	return [
		...Object.values(EXPORTER),
		exporterKey,
		KEY_NAME,
		EQUIPMENT.name,
		equipmentId,
		sessionId,
		WORKOUT_DATE,
		unused.id,
		UNUSED_EXERCISE.name,
		...numbers.map(String)
	];
}

test('a setup exported from one server works on another, and says nothing else about the person', async () => {
	const customId = await useCustomExercise();
	const privateText = await addPrivateData(customId);
	const { setup } = await exporterAgent.currentSetup();

	const file = await exporter.exportSetup();
	// The random digits of the exercise's own ID could match a number by chance.
	const lowerCaseText = file.text.replaceAll(customId, '').toLowerCase();
	const leaked = privateText.filter((text) => lowerCaseText.includes(text.toLowerCase()));
	expect(leaked).toEqual([]);
	// These three fields, holding only this, leave no room for anything that wasn't searched for.
	const exported = JSON.parse(file.text);
	expect(exported).toEqual({
		format: 'ironaut-export/1',
		setup,
		exercises: [{ id: customId, ...USED_EXERCISE }]
	});

	// The second server has only the file to go on.
	await firstServer.stop();
	await importer.importSetup(file.path);
	await importer.sees(`${USED_EXERCISE.name}: cable. Works lats, and also biceps`);
	await importer.acceptProposal();

	expect((await importerAgent.currentSetup()).setup).toEqual(setup);
	const firstDay = setup.programme.days[setup.programme.rotation[0]];
	await importer.startWorkout(firstDay.name, '40');
	await importer.sees(USED_EXERCISE.name);
	await importer.sees('Done');
});
