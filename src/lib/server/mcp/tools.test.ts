import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import Ajv from 'ajv/dist/2020';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { WorkoutSet } from '../../history/index.ts';
import {
	defaultSetup,
	fiveByFiveExampleSetup,
	heavyDutyExampleSetup,
	validateSetup,
	type Setup
} from '../../setup/index.ts';
import { addAccount, signedInDevice } from '../auth/testing.ts';
import type { User } from '../auth/accounts.ts';
import type { Db } from '../db/index.ts';
import { createTestDb } from '../db/testing.ts';
import { addEquipment } from '../equipment/index.ts';
import { createCustomExercise, updateCustomExercise, userExerciseIds } from '../exercises/index.ts';
import { addSession, addSet, editSet } from '../history/index.ts';
import { saveToken, startConnection } from '../oauth/connections.ts';
import { ACCESS_LEVELS, READ } from '../oauth/scopes.ts';
import { appFetch, ORIGIN } from '../oauth/testing.ts';
import { approveProposal } from '../setups/decide.ts';
import { proposeSetup } from '../setups/index.ts';

/** The tools as an app calls them: over HTTP, with a connection's access token. */

let db: Db;
let ann: User;
let ben: User;

vi.mock('$app/env', () => ({ dev: false, building: false }));
vi.mock(import('../db/index.ts'), async (original) => ({ ...(await original()), getDb: () => db }));

beforeEach(async () => {
	vi.stubEnv('ORIGIN', ORIGIN);
	db = createTestDb();
	ann = await addAccount(db, 'Ann');
	ben = await addAccount(db, 'Ben');
	return () => {
		vi.unstubAllEnvs();
		vi.restoreAllMocks();
	};
});

async function connect(user: User, scope = READ) {
	const connection = startConnection(db, {
		userId: user.id,
		appId: 'https://app.example.org/details.json',
		appName: 'Test App',
		scope
	});
	const token = crypto.randomUUID();
	saveToken(db, token, {
		connectionId: connection.id,
		kind: 'access',
		expiresAt: new Date(Date.now() + 60_000),
		details: { scope, aud: `${ORIGIN}/mcp` }
	});
	const client = new Client({ name: 'test', version: '1' });
	await client.connect(
		new StreamableHTTPClientTransport(new URL(`${ORIGIN}/mcp`), {
			requestInit: { headers: { authorization: `Bearer ${token}` } },
			fetch: appFetch
		})
	);
	return client;
}

interface Reply {
	isError: boolean;
	text: string;
	// Each tool has its own shape, and the client checks it against the one it was told.
	data: any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

async function call(name: string, args: object = {}, user = ann, scope = READ): Promise<Reply> {
	const client = await connect(user, scope);
	// The client checks replies only for tools it has listed.
	await client.listTools();
	const reply = await client.callTool({ name, arguments: { ...args } });
	const [{ text }] = reply.content as { text: string }[];
	return { isError: reply.isError === true, text, data: reply.structuredContent };
}

const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

/** Logs a workout on a day of December 2026. Its IDs come from `number`, which is unique per person. */
function logWorkout(user: User, number: number, day: number, sets: Partial<WorkoutSet>[] = [{}]) {
	const date = `2026-12-${String(day).padStart(2, '0')}`;
	const sessionId = uuid(number);
	addSession(db, user.id, {
		id: sessionId,
		date,
		startedAt: `${date}T18:00:00.000Z`,
		setupDay: 'push'
	});
	return sets.map((values, index) => {
		const set: WorkoutSet = {
			id: uuid(number * 1000 + index),
			sessionId,
			exercise: 'barbell-bench-press',
			equipment: 'gone',
			position: 1,
			weightKg: 60,
			fullReps: 8,
			partialReps: 0,
			restPauseReps: 0,
			isWarmup: false,
			reachedFailure: false,
			setupRevision: 1,
			completedAt: `${date}T18:05:00.000Z`,
			...values
		};
		addSet(db, user.id, set);
		return set;
	});
}

const december = { from: '2026-12-01', to: '2026-12-31' };

function addExercise(user: User, name: string) {
	const added = createCustomExercise(db, user.id, {
		requestId: crypto.randomUUID(),
		name,
		equipment: 'barbell',
		mainMuscles: ['quads'],
		secondaryMuscles: []
	});
	if ('errors' in added) throw new Error(JSON.stringify(added.errors));
	return added.exercise.id;
}

function useSetup(user: User, setup: Setup) {
	const proposed = proposeSetup(db, user.id, { setup, baseRevision: 1 });
	if (!('proposal' in proposed)) throw new Error(JSON.stringify(proposed));
	approveProposal(db, signedInDevice(db, user).cookies, proposed.proposal.id);
}

describe('every tool', () => {
	test.each(ACCESS_LEVELS)('works with $label', async ({ scope }) => {
		logWorkout(ann, 1, 1);
		const { tools } = await (await connect(ann, scope)).listTools();
		expect(tools.map(({ name }) => name)).toEqual([
			'get_schema',
			'get_setup',
			'search_exercises',
			'read_history'
		]);

		for (const [name, args] of [
			['get_schema', {}],
			['get_setup', {}],
			['search_exercises', { query: 'bench' }],
			['read_history', december]
		] as const) {
			const { isError, text, data } = await call(name, args, ann, scope);
			expect(isError, name).toBe(false);
			expect(JSON.parse(text)).toEqual(data);
		}
	});

	test('is described, says it only reads, and describes each input', async () => {
		const { tools } = await (await connect(ann)).listTools();
		for (const { title, description, inputSchema, outputSchema, annotations } of tools) {
			expect(title).toBeTruthy();
			expect(description).toBeTruthy();
			expect(outputSchema).toBeDefined();
			expect(annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
			for (const input of Object.values(inputSchema.properties ?? {})) {
				expect(input).toHaveProperty('description');
			}
		}
	});

	test('refuses a field it does not have', async () => {
		for (const [name, args] of [
			['get_schema', {}],
			['get_setup', {}],
			['search_exercises', { query: 'bench' }],
			['read_history', december]
		] as const) {
			const { isError, text } = await call(name, { ...args, userId: ben.id });
			expect(isError, name).toBe(true);
			expect(text).toContain('userId');
		}
	});

	test('hides the reason for a crash from the app and logs it', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		const client = await connect(ann);
		db.$client.pragma('foreign_keys = OFF');
		db.$client.exec('DROP TABLE workout_sets');

		const reply = await client.callTool({ name: 'read_history', arguments: december });

		expect(reply.isError).toBe(true);
		expect(JSON.stringify(reply.content)).not.toContain('workout_sets');
		expect(log).toHaveBeenCalledWith(
			expect.stringContaining('read_history'),
			expect.objectContaining({ message: expect.stringMatching(/workout_sets/) })
		);
	});
});

describe('get_schema', () => {
	test('gives the default, Heavy Duty and 5x5 setups, which fit the format it gives', async () => {
		const { data } = await call('get_schema');
		const examples = data.examples.map(({ setup }: { setup: Setup }) => setup);
		expect(examples).toEqual([defaultSetup, heavyDutyExampleSetup, fiveByFiveExampleSetup]);

		const fitsFormat = new Ajv().compile(data.format);
		for (const setup of examples) {
			expect(fitsFormat(setup)).toBe(true);
			expect(validateSetup(setup, userExerciseIds(db, ann.id)).ok).toBe(true);
		}
	});

	test('describes every component, condition and result', async () => {
		const { data } = await call('get_schema');
		const { screens, progression } = data.format.properties;
		const components = screens.properties.workout.items.oneOf;
		const rule = progression.additionalProperties.items.properties;

		expect(components).toHaveLength(10);
		for (const { description, properties } of components) {
			expect(description).toBeTruthy();
			for (const option of Object.values(properties)) expect(option).toHaveProperty('description');
		}
		expect(Object.keys(rule.when.properties)).toEqual([
			'allSetsAtLeast',
			'anySetBelow',
			'declines',
			'sessionsAtWeight'
		]);
		expect(Object.keys(rule.then.properties)).toEqual(['weight', 'aimReps', 'flag']);
	});
});

describe('get_setup', () => {
	test('gives someone new the default setup as revision 1', async () => {
		const { data } = await call('get_setup');
		expect(data).toMatchObject({ revision: 1, setup: defaultSetup });
		expect(data.exerciseNames['barbell-squat']).toBe('Barbell Squat');
	});

	test("gives the approved setup, not a waiting one or another person's", async () => {
		const exercise = addExercise(ann, 'Zercher Squat');
		const setup = structuredClone(heavyDutyExampleSetup);
		setup.programme.days.legs.exercises[0].exercise = exercise;
		useSetup(ann, setup);
		proposeSetup(db, ann.id, { setup: fiveByFiveExampleSetup, baseRevision: 2 });

		const { data } = await call('get_setup');
		expect(data).toMatchObject({ revision: 2, setup });
		expect(data.exerciseNames[exercise]).toBe('Zercher Squat');

		const bens = await call('get_setup', {}, ben);
		expect(bens.data).toMatchObject({ revision: 1, setup: defaultSetup });
	});
});

describe('search_exercises', () => {
	test('finds built-in and custom exercises with their IDs', async () => {
		const id = addExercise(ann, 'Zercher Squat');
		const { data } = await call('search_exercises', { query: 'barbell squat' });
		expect(data.exercises).toContainEqual(
			expect.objectContaining({ id: 'barbell-squat', name: 'Barbell Squat', isCustom: false })
		);
		expect(data.exercises).toContainEqual({
			id,
			name: 'Zercher Squat',
			equipment: 'barbell',
			mainMuscles: ['quads'],
			secondaryMuscles: [],
			isCustom: true
		});
		expect(data.totalMatches).toBe(data.exercises.length);
	});

	test("leaves out hidden exercises and other people's", async () => {
		const hidden = addExercise(ann, 'Zercher Squat');
		updateCustomExercise(db, ann.id, hidden, { isHidden: true });
		addExercise(ben, 'Zercher Lunge');

		const { data } = await call('search_exercises', { query: 'zercher' });
		expect(data).toEqual({ exercises: [], totalMatches: 0 });
	});

	test('says how many match when there are too many to return', async () => {
		const id = addExercise(ann, 'Zercher Squat');
		const { data } = await call('search_exercises', { query: '' });
		expect(data.exercises).toHaveLength(50);
		expect(data.exercises[0].id).toBe(id);
		expect(data.totalMatches).toBe(userExerciseIds(db, ann.id).size);
	});
});

describe('read_history', () => {
	const idsOf = ({ data }: Reply) => data.sessions.map(({ id }: { id: string }) => id);

	test('gives the sessions and sets in a range of dates, newest first and in kg', async () => {
		const bar = addEquipment(db, ann.id, {
			name: 'Garage bar',
			type: 'barbell',
			weights: { listKg: [20, 60] }
		});
		logWorkout(ann, 1, 1);
		logWorkout(ann, 2, 2, [
			{ equipment: bar.id, weightKg: 61.23496995, partialReps: 2, restPauseReps: 3 }
		]);
		logWorkout(ann, 3, 3, []);
		logWorkout(ann, 4, 4);

		const { data } = await call('read_history', { from: '2026-12-02', to: '2026-12-03' });
		expect(data).toEqual({
			hasMore: false,
			sessions: [
				expect.objectContaining({ id: uuid(3), sets: [] }),
				{
					id: uuid(2),
					date: '2026-12-02',
					startedAt: '2026-12-02T18:00:00.000Z',
					setupDay: 'push',
					sets: [
						{
							exercise: 'barbell-bench-press',
							exerciseName: 'Barbell Bench Press',
							equipment: bar.id,
							equipmentName: 'Garage bar',
							position: 1,
							weightKg: 61.23496995,
							fullReps: 8,
							partialReps: 2,
							restPauseReps: 3,
							isWarmup: false,
							reachedFailure: false,
							setupRevision: 1,
							completedAt: '2026-12-02T18:05:00.000Z'
						}
					]
				}
			]
		});
	});

	test('gives every session with an exercise, and only its sets', async () => {
		const id = addExercise(ann, 'Zercher Squat');
		updateCustomExercise(db, ann.id, id, { isHidden: true });
		logWorkout(ann, 1, 1, [{ exercise: id }, { exercise: 'deadlift' }]);
		logWorkout(ann, 2, 2, [{ exercise: 'deadlift' }]);

		const { data } = await call('read_history', { exercise: id });
		expect(data.sessions).toHaveLength(1);
		expect(data.sessions[0].sets).toMatchObject([
			{ exercise: id, exerciseName: 'Zercher Squat', equipmentName: 'unknown' }
		]);
	});

	test("leaves out removed sets and other people's history", async () => {
		const [removed] = logWorkout(ann, 1, 1, [{ fullReps: 5 }, { fullReps: 6 }]);
		editSet(db, ann.id, {
			id: uuid(9),
			editedAt: '2026-12-02T00:00:00.000Z',
			isRemoved: true,
			set: removed
		});
		logWorkout(ben, 1, 1, [{ fullReps: 20 }]);
		logWorkout(ben, 2, 2);

		for (const filter of [december, { exercise: 'barbell-bench-press' }]) {
			const { data } = await call('read_history', filter);
			expect(data.sessions).toHaveLength(1);
			expect(data.sessions[0].sets).toMatchObject([{ fullReps: 6 }]);
		}
	});

	test.each([december, { exercise: 'barbell-bench-press' }])(
		'says when there is more, and pages through all of it with %o',
		async (filter) => {
			const fortySets = Array.from({ length: 40 }, () => ({}));
			for (const number of [1, 2, 3, 4, 5]) logWorkout(ann, number, number, fortySets);

			const first = await call('read_history', filter);
			expect(idsOf(first)).toEqual([uuid(5), uuid(4)]);
			expect(first.data.hasMore).toBe(true);

			// A workout that arrives between pages doesn't repeat or skip any.
			logWorkout(ann, 6, 6, fortySets);
			const second = await call('read_history', {
				...filter,
				pageToken: first.data.nextPageToken
			});
			expect(idsOf(second)).toEqual([uuid(3), uuid(2)]);

			const last = await call('read_history', {
				...filter,
				pageToken: second.data.nextPageToken
			});
			expect(idsOf(last)).toEqual([uuid(1)]);
			expect(last.data.hasMore).toBe(false);
			expect(last.data).not.toHaveProperty('nextPageToken');
		}
	);

	test('gives a session whole even if it is longer than a page', async () => {
		logWorkout(ann, 1, 1);
		logWorkout(
			ann,
			2,
			2,
			Array.from({ length: 101 }, () => ({}))
		);
		const { data } = await call('read_history', december);
		expect(data.sessions).toHaveLength(1);
		expect(data.sessions[0].sets).toHaveLength(101);
		expect(data.hasMore).toBe(true);
	});

	test('pages through sessions that have no sets and started together', async () => {
		for (let number = 1; number <= 51; number++) logWorkout(ann, number, 1, []);
		const first = await call('read_history', december);
		const second = await call('read_history', {
			...december,
			pageToken: first.data.nextPageToken
		});
		expect(idsOf(first)).toHaveLength(50);
		expect(idsOf(second)).toEqual([uuid(1)]);
	});

	test.each([
		[{}, 'Give both `from` and `to`, or only `exercise`'],
		[{ from: '2026-12-01' }, 'Give both `from` and `to`, or only `exercise`'],
		[{ ...december, exercise: 'deadlift' }, 'Give both `from` and `to`, or only `exercise`'],
		[{ from: '2026-12-02', to: '2026-12-01' }, '`from` has to be on or before `to`'],
		[{ from: '2026-02-30', to: '2026-12-01' }, 'Use a real date written as YYYY-MM-DD'],
		[{ ...december, pageToken: '2' }, 'Use the nextPageToken from the last reply']
	])('refuses %o and says what to send', async (args, message) => {
		const { isError, text } = await call('read_history', args);
		expect(isError).toBe(true);
		expect(text).toContain(message);
	});

	test('says that weights are in kg', async () => {
		const { tools } = await (await connect(ann)).listTools();
		const { description } = tools.find(({ name }) => name === 'read_history')!;
		expect(description).toContain('All weights are in kg');
	});
});
