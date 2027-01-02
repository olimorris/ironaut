import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Setup } from '#lib/setup/index.ts';
import { Agent } from './agent.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// "An agent can create a Heavy Duty programme from one conversation, using only the MCP tools."

let server: Server;
let person: Person;
let agent: Agent;

beforeAll(async () => {
	server = await startServer();
	person = await Person.signUp(server, {
		username: 'Ann',
		email: 'ann@example.org',
		password: 'correct horse battery'
	});
	agent = await Agent.connect(server.origin, await person.makeKey('Scripted agent'));
});

afterAll(async () => {
	await agent?.close();
	await person?.close();
	await server?.stop();
});

/** What the person asked for, by the names they'd use. */
const REQUESTED_DAYS = {
	'chest-back': {
		name: 'Chest and back',
		lifts: ['Pec Deck', 'Underhand Lat Pulldown', 'Deadlift']
	},
	legs: { name: 'Legs', lifts: ['Leg Extension', 'Leg Press', 'Standing Calf Raise'] },
	'delts-arms': { name: 'Delts and arms', lifts: ['Machine Lateral Raise', 'Triceps Pushdown'] }
};

/** One set to failure for each lift, 6 to 10 reps, and more weight once 10 is reached. */
async function writeHeavyDutySetup(agent: Agent): Promise<Setup> {
	const days: Setup['programme']['days'] = {};
	for (const [key, { name, lifts }] of Object.entries(REQUESTED_DAYS)) {
		const exercises = [];
		for (const lift of lifts) {
			exercises.push({
				exercise: await agent.findExercise(lift),
				sets: 1,
				repRange: [6, 10] as [number, number],
				toFailure: true,
				warmup: 'ramp',
				progression: 'to-failure'
			});
		}
		days[key] = { name, exercises };
	}
	return {
		schema: 'ironaut/1',
		name: 'Heavy Duty',
		programme: { rotation: Object.keys(days), minRestDays: 2, days },
		warmups: { ramp: [{ percent: 60, reps: 5 }] },
		progression: {
			'to-failure': [
				{
					when: { allSetsAtLeast: 'range.max' },
					then: { weight: 'increase', aimReps: 'range.min' }
				},
				{ then: { weight: 'hold', aimReps: 'last+1' } }
			]
		},
		voice: { beforeSet: 'One set of {exercise}. Go until you cannot move it.' },
		screens: {
			workoutStyle: 'one-set',
			workout: [
				{ component: 'cue', position: 'top' },
				{ component: 'target', size: 'large' },
				{ component: 'weight-stepper' },
				{ component: 'rep-stepper', start: 'aimReps' },
				{ component: 'done-button', size: 'large' }
			]
		}
	};
}

test('an agent creates a Heavy Duty programme, and it goes live when the person accepts it', async () => {
	const before = await agent.currentSetup();
	const heavyDuty = await writeHeavyDutySetup(agent);
	const { changes } = await agent.call<{ changes: string[] }>('propose_change', {
		requestId: crypto.randomUUID(),
		baseRevision: before.revision,
		setup: heavyDuty
	});
	expect(changes).not.toEqual([]);

	// Until the person accepts, nothing is different.
	expect(await agent.currentSetup()).toEqual(before);
	await person.open('/');
	await person.sees('Next workout');
	expect(await person.readScreen()).not.toContain('Chest and back');

	await person.open('/setups');
	expect(await person.readProposedChanges()).toEqual(changes);
	await person.acceptProposal();

	expect(await agent.currentSetup()).toMatchObject({
		revision: before.revision + 1,
		setup: heavyDuty
	});
	await person.startWorkout('Chest and back', '40');
	await person.sees('One set of Pec Deck. Go until you cannot move it.');
});
