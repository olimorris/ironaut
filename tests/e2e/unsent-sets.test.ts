import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { fiveByFiveExampleSetup } from '#lib/setup/built-in/five-by-five.ts';
import { heavyDutyExampleSetup } from '#lib/setup/built-in/heavy-duty.ts';
import type { SetupExport } from '#lib/setup/index.ts';
import { unsentSetsText } from '#lib/workout/unsent-sets.svelte.ts';
import { ALL_DUO_POSITIONS } from './duo.ts';
import { Person } from './person.ts';
import { startServer, type Server } from './server.ts';

// The line about unsent sets goes when the server answers, which can be just as someone taps.
// Nothing below it may move then.

const SETS_PATH = '/api/v1/sets';
const ONE_UNSENT = unsentSetsText(1)!;
/** In none of the setups, so it has no history. */
const NEW_EXERCISE = 'Barbell Curl';

describe.each([
	{ name: 'the default setup', setup: null, day: 'Push', hasOneSetEach: false },
	{ name: 'Heavy Duty', setup: heavyDutyExampleSetup, day: 'Push', hasOneSetEach: true },
	{ name: '5x5', setup: fiveByFiveExampleSetup, day: 'Workout A', hasOneSetEach: false }
])('unsent sets with $name', ({ setup, day, hasOneSetEach }) => {
	let server: Server;
	let person: Person;
	const filesFolder = mkdtempSync(join(tmpdir(), 'ironaut-e2e-files-'));

	beforeAll(async () => {
		server = await startServer();
		person = await Person.signUp(server, {
			username: 'Ann',
			email: 'ann@example.org',
			password: 'correct horse battery'
		});
		if (!setup) {
			await person.useOneSetScreen();
			return;
		}
		const path = join(filesFolder, 'setup.json');
		const screens = { ...setup.screens, workoutStyle: 'one-set' as const };
		const file: SetupExport = {
			format: 'ironaut-export/1',
			setup: { ...setup, screens },
			exercises: []
		};
		writeFileSync(path, JSON.stringify(file));
		await person.importSetup(path);
		await person.acceptProposal();
	});

	afterAll(async () => {
		await person?.close();
		await server?.stop();
		rmSync(filesFolder, { recursive: true, force: true });
	});

	/** Starts a workout and logs its first set, with the server's answer held back. */
	async function logSetWithoutAnswer() {
		await person.open('/');
		await person.tapStart(day);
		const held = server.connection.holdNextReply('POST', SETS_PATH);
		await person.logSet(40, 5);
		const release = await held;
		await person.seesUnsentLine(ONE_UNSENT);
		return release;
	}

	/** Leaves no history behind, so that the next workout asks for starting weights again. */
	async function discardWorkout() {
		await person.tapButton('Undo last set');
		await person.hasNothingWaiting();
		await person.finishEarly();
	}

	/** The server answers just as someone taps "Use this weight". */
	async function tapAsAnswerArrives() {
		const release = await logSetWithoutAnswer();
		// With one set to each exercise, Done has already led to one with no history.
		if (!hasOneSetEach) await person.swapExercise(NEW_EXERCISE);
		await person.typeInto('main form input', '40');
		const point = await person.pickTapPoint('Use this weight');

		release();
		await person.seesUnsentLineGo();
		await person.tapPoint(point);

		try {
			await expect.poll(() => person.readScreen()).not.toContain('Starting weight');
			expect(await person.readReps()).not.toBe('');
		} finally {
			// So that a missed tap doesn't fail the tests after it too.
			await discardWorkout();
		}
	}

	test('the first stepper stays in place when the server answers', async () => {
		const release = await logSetWithoutAnswer();
		if (hasOneSetEach) {
			await person.typeInto('main form input', '40');
			await person.tapButton('Use this weight');
		}
		const place = await person.readFirstStepperPlace();

		release();
		await person.seesUnsentLineGo();

		try {
			expect(await person.readFirstStepperPlace()).toEqual(place);
		} finally {
			await discardWorkout();
		}
	});

	test('a tap lands as the server answers, on an ordinary phone', tapAsAnswerArrives);

	describe('on a Duo', () => {
		beforeAll(async () => {
			await person.useDuo();
			await person.open('/');
		});

		test.each(ALL_DUO_POSITIONS)('a tap lands as the server answers, %s', async (position) => {
			await person.holdDuo(position);
			await tapAsAnswerArrives();
		});

		test.each(ALL_DUO_POSITIONS)('the line fits %s', async (position) => {
			await person.holdDuo(position);
			const release = await logSetWithoutAnswer();

			expect(await person.findLayoutProblems()).toEqual([]);
			expect(await person.isUncovered(ONE_UNSENT)).toBe(true);

			release();
			await person.seesUnsentLineGo();
			await discardWorkout();
		});
	});
});
