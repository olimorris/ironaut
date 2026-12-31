import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Setup, SetupExport } from '#lib/setup/index.ts';
import { Agent, type CurrentSetup } from './agent.ts';
import { Person, RESTORE_BUTTON } from './person.ts';
import { startServer, type Server } from './server.ts';

// "A user can undo any setup change in one tap."

const CUSTOM_ID = 'custom-0123456789abcdef';

let server: Server;
let person: Person;
let agent: Agent;
let filesFolder: string;

// Each test gets a new install, because a first change leaves the shortest list of versions.
beforeEach(async () => {
	filesFolder = mkdtempSync(join(tmpdir(), 'ironaut-e2e-files-'));
	server = await startServer();
	person = await Person.signUp(server, {
		username: 'Ann',
		email: 'ann@example.org',
		password: 'correct horse battery'
	});
	agent = await Agent.connect(server.origin, await person.makeKey('Scripted agent'));
});

afterEach(async () => {
	await agent?.close();
	await person?.close();
	await server?.stop();
	rmSync(filesFolder, { recursive: true, force: true });
});

/** Changes the programme, rules, messages and screen, so that undo has all of them to put back. */
function changeEveryPart(setup: Setup): Setup {
	const changed = structuredClone(setup);
	changed.name = 'New plan';
	for (const day of Object.values(changed.programme.days)) {
		day.name = `New ${day.name}`;
		for (const exercise of day.exercises) {
			exercise.sets = 1;
			exercise.progression = 'hold';
		}
	}
	changed.progression = { hold: [{ then: { weight: 'hold' } }] };
	changed.voice = { beforeSet: 'A new message' };
	changed.screens.workout = [
		{ component: 'cue' },
		{ component: 'target' },
		{ component: 'rep-stepper' },
		{ component: 'done-button' }
	];
	return changed;
}

/** Leaves a change from the agent waiting on the Setup screen. Returns the setup it would make. */
async function proposeFromAgent({ revision, setup }: CurrentSetup) {
	const changed = changeEveryPart(setup);
	await agent.call('propose_change', { baseRevision: revision, setup: changed });
	await person.open('/setups');
	return changed;
}

/** The same for a change from a file, which also brings an exercise that isn't on this server. */
async function proposeFromImport({ setup }: CurrentSetup) {
	const changed = changeEveryPart(setup);
	const [firstDay] = changed.programme.rotation;
	changed.programme.days[firstDay].exercises[0].exercise = CUSTOM_ID;
	const file: SetupExport = {
		format: 'ironaut-export/1',
		setup: changed,
		exercises: [
			{
				id: CUSTOM_ID,
				name: 'Zercher Carry',
				equipment: 'barbell',
				mainMuscles: ['abs'],
				secondaryMuscles: []
			}
		]
	};
	const path = join(filesFolder, 'shared-setup.json');
	writeFileSync(path, JSON.stringify(file));
	await person.importSetup(path);
	return changed;
}

describe.each([
	{ source: 'an agent', propose: proposeFromAgent },
	{ source: 'an import', propose: proposeFromImport }
])('a change from $source', ({ propose }) => {
	/** Accepts the change, and checks that it's live. Returns the setup from before it. */
	async function acceptChange() {
		const before = await agent.currentSetup();
		const changed = await propose(before);
		await person.acceptProposal();
		expect((await agent.currentSetup()).setup).toEqual(changed);
		return before.setup;
	}

	/** Undoes the change with one tap, and checks that the setup from before it is live again. */
	async function undoWithOneTap(setupBefore: Setup) {
		await person.undoLastChange();
		await vi.waitFor(async () => expect((await agent.currentSetup()).setup).toEqual(setupBefore), {
			timeout: 20_000,
			interval: 200
		});
		await person.open('/');
		await person.sees(
			`Start ${setupBefore.programme.days[setupBefore.programme.rotation[0]].name}`
		);
	}

	test('is undone with one tap when the Setup screen is opened later', async () => {
		const setupBefore = await acceptChange();
		await person.open('/setups');
		await undoWithOneTap(setupBefore);
	});

	// The app fails this check. On a phone, the "Accepted" message covers the Restore button of a
	// first change. The button is at the end of the page, so it can't be scrolled clear, and the
	// message stays until it's dismissed, which is a second tap. Only that failure passes here. Once
	// the app is fixed this turns red: replace the `expect` with `await undoWithOneTap(setupBefore)`,
	// and rename the test.
	test('KNOWN FAILURE: takes more than one tap to undo right after accepting it', async () => {
		const setupBefore = await acceptChange();
		await expect(undoWithOneTap(setupBefore)).rejects.toThrow(
			`"Accepted. Your setup is updated." covers ${RESTORE_BUTTON}`
		);
	});
});
