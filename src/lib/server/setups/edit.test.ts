import { beforeEach, describe, expect, test } from 'vitest';
import { defaultSetup } from '../../setup/built-in/default.ts';
import { addWorkout } from '../../setup/edit/index.ts';
import type { Setup } from '../../setup/index.ts';
import { startSession } from '../auth/sessions.ts';
import { addAccount, Device } from '../auth/testing.ts';
import type { Db } from '../db/index.ts';
import {
	setupProposals,
	setupRevisions,
	workoutSessions,
	workoutSets,
	workoutSetVersions
} from '../db/schema.ts';
import { createTestDb } from '../db/testing.ts';
import { createCustomExercise } from '../exercises/index.ts';
import { addSession, addSet } from '../history/index.ts';
import { approveProposal, restoreRevision, saveEditedSetup } from './decide.ts';
import {
	currentRevision,
	listRevisions,
	proposeSetup,
	readProposal,
	readSetupToEdit
} from './index.ts';

let db: Db;
let annId: number;
let bobId: number;
let ann: Device;

beforeEach(async () => {
	db = createTestDb();
	annId = (await addAccount(db, 'Ann')).id;
	bobId = (await addAccount(db, 'Bob')).id;
	ann = new Device();
	startSession(db, ann.cookies, annId);
});

const named = (name: string): Setup => ({ ...structuredClone(defaultSetup), name });

const save = (setup: unknown, openedRevision = 1, device = ann) =>
	saveEditedSetup(db, device.cookies, { setup, openedRevision });

/** Records a workout with one set in history. */
function train(userId: number, setupDay: string) {
	const session = {
		id: crypto.randomUUID(),
		date: '2026-12-31',
		startedAt: '2026-12-31T18:30:00.000Z',
		setupDay
	};
	addSession(db, userId, session);
	addSet(db, userId, {
		id: crypto.randomUUID(),
		sessionId: session.id,
		exercise: 'barbell-squat',
		equipment: 'barbell',
		position: 1,
		weightKg: 100,
		fullReps: 5,
		partialReps: 0,
		restPauseReps: 0,
		isWarmup: false,
		reachedFailure: false,
		setupRevision: 1,
		completedAt: '2026-12-31T18:35:00.000Z'
	});
}

const storedSetups = () => ({
	revisions: db.select().from(setupRevisions).all(),
	proposals: db.select().from(setupProposals).all()
});

const storedHistory = () => ({
	sessions: db.select().from(workoutSessions).all(),
	sets: db.select().from(workoutSets).all(),
	versions: db.select().from(workoutSetVersions).all()
});

/** Checks that a save is refused and stores nothing, and returns the refusal. */
function refused(setup: unknown, openedRevision = 1, device = ann) {
	currentRevision(db, annId);
	const before = storedSetups();
	const result = save(setup, openedRevision, device);
	expect(storedSetups()).toEqual(before);
	return result;
}

test('saving adds one current revision, which can be undone, and no proposal', () => {
	currentRevision(db, annId);

	const result = save(named('Mine'));

	expect(result).toEqual({ current: currentRevision(db, annId) });
	expect(currentRevision(db, annId)).toMatchObject({ revision: 2, setup: named('Mine') });
	expect(listRevisions(db, annId)).toHaveLength(2);
	expect(storedSetups().proposals).toEqual([]);

	restoreRevision(db, ann.cookies, 1);
	expect(currentRevision(db, annId).setup).toEqual(defaultSetup);
});

test('refuses a save if the setup has changed since it was opened', () => {
	save(named('From another device'));

	expect(refused(named('Late'))).toEqual({
		outOfDate: currentRevision(db, annId),
		message: expect.stringContaining('your setup has changed since you opened it')
	});
});

test('refuses an invalid setup', () => {
	const setup = named('Mine');
	setup.programme.days.push.exercises = [];

	expect(refused(setup)).toEqual({
		errors: [{ path: 'programme.days.push.exercises', message: 'Must have at least 1 item' }]
	});
});

test.each([
	['their own', () => annId, true],
	["someone else's", () => bobId, false]
])('with %s custom exercise, saves: %s', (_, owner, isSaved) => {
	const created = createCustomExercise(db, owner(), {
		requestId: crypto.randomUUID(),
		name: 'Sled push',
		equipment: 'machine',
		mainMuscles: ['quads'],
		secondaryMuscles: []
	});
	if (!('exercise' in created)) throw new Error('The test exercise was refused');
	const setup = named('Mine');
	setup.programme.days.push.exercises[0].exercise = created.exercise.id;

	expect('current' in save(setup)).toBe(isSaved);
	expect(listRevisions(db, annId)).toHaveLength(isSaved ? 2 : 1);
});

describe('workout keys', () => {
	/** The default setup with a new workout under `key`. */
	function withWorkout(key: string): Setup {
		const setup = named('Mine');
		setup.programme.days[key] = structuredClone(setup.programme.days.push);
		setup.programme.rotation.push(key);
		return setup;
	}

	test('refuses a new key that history uses, even if it arrived after opening', () => {
		const opened = readSetupToEdit(db, annId);
		if (!('setup' in opened)) throw new Error('The setup could not be opened');
		const { setup, workoutKey } = addWorkout(
			opened.setup,
			'Arms',
			opened.setup,
			opened.usedWorkoutKeys
		);
		setup.programme.days[workoutKey].exercises = setup.programme.days.push.exercises;
		train(annId, workoutKey);

		expect(refused(setup)).toEqual({
			errors: [
				{ path: 'programme.days.arms', message: expect.stringContaining('"Arms" can\'t be saved') }
			]
		});
	});

	test("saves a new key that only someone else's history uses", () => {
		train(bobId, 'arms');

		expect(save(withWorkout('arms'))).toHaveProperty('current');
	});

	test('keeps a key that is in both the current setup and history', () => {
		train(annId, 'push');

		expect(save(named('Mine'))).toHaveProperty('current');
	});
});

test('saving changes nothing in history', () => {
	train(annId, 'push');
	const before = storedHistory();
	const setup = named('Mine');
	delete setup.programme.days.push;
	setup.programme.rotation = ['pull', 'legs'];

	expect(save(setup)).toHaveProperty('current');
	expect(storedHistory()).toEqual(before);
});

test('refuses a save without a valid session', () => {
	expect(refused(named('Mine'), 1, new Device())).toEqual({ notSignedIn: true });
});

describe('opening', () => {
	test('gives the current setup, its revision and the keys in history', () => {
		train(annId, 'removed');
		save(named('Mine'));

		expect(readSetupToEdit(db, annId)).toEqual({
			setup: named('Mine'),
			revision: 2,
			usedWorkoutKeys: new Set(['removed']),
			hasWaitingProposal: false
		});
	});

	test('says a proposal is waiting until saving puts it out of date', () => {
		const result = proposeSetup(db, annId, { setup: named('Agent'), baseRevision: 1 });
		if (!('proposal' in result)) throw new Error('The test proposal was refused');
		const { id } = result.proposal;
		expect(readSetupToEdit(db, annId)).toMatchObject({ hasWaitingProposal: true });

		save(named('Mine'));

		expect(readSetupToEdit(db, annId)).toMatchObject({ hasWaitingProposal: false });
		expect(readProposal(db, annId, id)).toMatchObject({ isOutOfDate: true });
		expect(approveProposal(db, ann.cookies, id)).toHaveProperty('outOfDate');
		expect(currentRevision(db, annId).setup.name).toBe('Mine');
	});
});
