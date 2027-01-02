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
import { addEquipment, listEquipment, removeEquipment } from '../equipment/index.ts';
import { createCustomExercise, updateCustomExercise, userExerciseIds } from '../exercises/index.ts';
import { addSession, addSet, editSet, readHistory } from '../history/index.ts';
import { saveToken, startConnection } from '../oauth/connections.ts';
import { ACCESS_LEVELS, PROPOSE, READ } from '../oauth/scopes.ts';
import { appFetch, ORIGIN } from '../oauth/testing.ts';
import { approveProposal, rejectProposal } from '../setups/decide.ts';
import {
	currentRevision,
	listProposals,
	listRevisions,
	proposeSetup,
	readProposal
} from '../setups/index.ts';
import { saveStrongImport } from '../strong/index.ts';
import { setWeightUnit } from '../weight/unit.ts';
import { UNPLANNED_WORKOUT_DAY } from '../../workout/rotation.ts';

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
function logWorkout(
	user: User,
	number: number,
	day: number,
	sets: Partial<WorkoutSet>[] = [{}],
	setupDay = 'push'
) {
	const date = `2026-12-${String(day).padStart(2, '0')}`;
	const sessionId = uuid(number);
	addSession(db, user.id, {
		id: sessionId,
		date,
		startedAt: `${date}T18:00:00.000Z`,
		setupDay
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

/** Two made-up workouts from a Strong export, each with three hard sets of the bench press. */
function importFromStrong(user: User, workoutName: string) {
	const set = { weightKg: 32, reps: 6, isWarmUp: false, reachedFailure: false };
	const imported = saveStrongImport(db, user.id, {
		workouts: ['2026-12-01T18:00:00', '2026-12-03T18:00:00'].map((startedAt) => ({
			name: workoutName,
			startedAt,
			exercises: [{ name: 'Bench', sets: [set, set, set] }]
		})),
		choices: new Map([['Bench', { kind: 'existing', exerciseId: 'barbell-bench-press' }]]),
		timeZone: 'Europe/Oslo'
	});
	if ('errors' in imported) throw new Error(JSON.stringify(imported.errors));
}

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

const PROPOSES = `${READ} ${PROPOSE}`;

const zercherSquat = {
	requestId: uuid(1),
	name: 'Zercher Squat',
	equipment: 'barbell',
	mainMuscles: ['quads'],
	secondaryMuscles: ['abs']
};

const pushDay = {
	requestId: uuid(2),
	date: '2026-12-01',
	setupDay: 'push',
	exercises: [{ exercise: 'barbell-bench-press', sets: [{ weightKg: 60, fullReps: 8 }] }]
};

const add = (name: string, args: object, user = ann) => call(name, args, user, PROPOSES);
const allHistory = (user = ann) =>
	readHistory(db, user.id, { from: '2000-01-01', to: '2100-01-01' });

const propose = (
	setup: unknown,
	baseRevision = 1,
	user = ann,
	requestId: string = crypto.randomUUID()
) => call('propose_change', { requestId, setup, baseRevision }, user, PROPOSES);

/** The default setup, but moving up in weight as soon as every set reaches the bottom of the range. */
function fasterSetup() {
	const setup = structuredClone(defaultSetup);
	setup.progression.double[1].when = { allSetsAtLeast: 'range.min' };
	return setup;
}

/** Input that each tool accepts, for someone whose first proposal is waiting. */
const validInputs: Record<string, object> = {
	get_schema: {},
	get_setup: {},
	propose_change: { requestId: uuid(3), setup: heavyDutyExampleSetup, baseRevision: 1 },
	preview_change: { proposalId: 1 },
	search_exercises: { query: 'bench' },
	create_exercise: zercherSquat,
	read_history: december,
	log_workout: pushDay
};

describe('every tool', () => {
	test.each(ACCESS_LEVELS)('works with $label', async ({ scope }) => {
		logWorkout(ann, 1, 1);
		const { tools } = await (await connect(ann, scope)).listTools();
		expect(tools.map(({ name }) => name)).toEqual([
			'get_schema',
			'get_setup',
			'propose_change',
			'preview_change',
			'search_exercises',
			'create_exercise',
			'read_history',
			'log_workout'
		]);
		proposeSetup(db, ann.id, { setup: fiveByFiveExampleSetup, baseRevision: 1 });

		for (const [name, args] of [
			['get_schema', {}],
			['get_setup', {}],
			['preview_change', { proposalId: 1 }],
			['search_exercises', { query: 'bench' }],
			['read_history', december]
		] as const) {
			const { isError, text, data } = await call(name, args, ann, scope);
			expect(isError, name).toBe(false);
			expect(JSON.parse(text)).toEqual(data);
		}
	});

	test('is described, says whether it only reads, and describes each input', async () => {
		const { tools } = await (await connect(ann)).listTools();
		for (const { name, title, description, inputSchema, outputSchema, annotations } of tools) {
			expect(title).toBeTruthy();
			expect(description).toBeTruthy();
			expect(outputSchema).toBeDefined();
			const readOnlyHint = !['propose_change', 'create_exercise', 'log_workout'].includes(name);
			expect(annotations).toMatchObject({ readOnlyHint, destructiveHint: false });
			for (const input of Object.values(inputSchema.properties ?? {})) {
				expect(input).toHaveProperty('description');
			}
		}
	});

	test('refuses a field it does not have', async () => {
		for (const [name, args] of Object.entries(validInputs)) {
			const { isError, text } = await call(name, { ...args, userId: ben.id }, ann, PROPOSES);
			expect(isError, name).toBe(true);
			expect(text).toContain('userId');
		}
	});

	test('leaves the setup and the proposals already made as they were', async () => {
		const { tools } = await (await connect(ann, PROPOSES)).listTools();
		// A new tool has to be added to the list, so that this covers it too.
		expect(Object.keys(validInputs).sort()).toEqual(tools.map(({ name }) => name).sort());

		proposeSetup(db, ann.id, { setup: fiveByFiveExampleSetup, baseRevision: 1 });
		const setupBefore = currentRevision(db, ann.id);
		const proposalBefore = readProposal(db, ann.id, 1);
		for (const [name, args] of Object.entries(validInputs)) {
			const { isError } = await call(name, args, ann, PROPOSES);
			expect(isError, name).toBe(false);
			expect(currentRevision(db, ann.id), name).toEqual(setupBefore);
			expect(listRevisions(db, ann.id), name).toHaveLength(1);
			expect(readProposal(db, ann.id, 1), name).toEqual(proposalBefore);
		}
		expect(listProposals(db, ann.id).map(({ status }) => status)).toEqual(['waiting', 'waiting']);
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

	test('describes notes, rests, supersets and workout styles, with their rules', async () => {
		const { data } = await call('get_schema');
		const { programme, screens } = data.format.properties;
		const exercise = programme.properties.days.additionalProperties.properties.exercises.items;
		const { note, restSeconds, superset } = exercise.properties;

		for (const field of [note, restSeconds, superset, screens.properties.workoutStyle]) {
			expect(field.description).toMatch(/Leav(e|ing) it out/);
		}
		expect(superset.description).toContain('one set of each exercise');
		expect(screens.properties.workoutStyle.description).toContain(
			'Leaving it out means "one-page".'
		);
		const rules = data.extraRules.join('\n');
		expect(rules).toContain('exactly one number for each of its `sets`');
		expect(rules).toContain('two or more exercises in the same day, all next to each other');
		expect(rules).toContain('`note` shows during a workout only on the one-page screen');
		expect(rules).toContain(
			'the `seconds` of the first `rest` timer is the rest for an exercise with no `restSeconds`'
		);
		expect(rules).toContain(
			'`restSeconds` and `superset` apply during a workout only on the one-page screen'
		);
	});

	test('warns that a rule that reduces the weight on declines can keep reducing', async () => {
		const { data } = await call('get_schema');
		const warning = data.extraRules.find((rule: string) => rule.includes('counts as a decline'));
		expect(warning).toContain('keep reducing');
		expect(warning).toContain('`"hold"` with a `flag`');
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
	test('gives an imported workout under a name that is not in the setup', async () => {
		importFromStrong(ann, 'Hotel gym');

		const { data } = await call('read_history', december);

		expect(data.sessions).toMatchObject([{ setupDay: 'Hotel gym' }, { setupDay: 'Hotel gym' }]);
		const { tools } = await (await connect(ann)).listTools();
		const { outputSchema } = tools.find(({ name }) => name === 'read_history')!;
		expect(JSON.stringify(outputSchema)).toContain('not a day in the setup');
	});

	test('gives an unplanned workout, and says what its setupDay means', async () => {
		logWorkout(ann, 1, 1, [{}], UNPLANNED_WORKOUT_DAY);

		const { data } = await call('read_history', december);

		expect(data.sessions).toMatchObject([
			{ setupDay: 'Unplanned workout', sets: [{ exercise: 'barbell-bench-press' }] }
		]);
		const { tools } = await (await connect(ann)).listTools();
		const { outputSchema } = tools.find(({ name }) => name === 'read_history')!;
		expect(JSON.stringify(outputSchema)).toContain('means they started with no exercises');
	});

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

	test("refuses an unknown ID and another person's exercise with the same message", async () => {
		const bens = addExercise(ben, 'Zercher Squat');
		logWorkout(ben, 1, 1, [{ exercise: bens }]);

		for (const exercise of ['barbel-bench-press', bens]) {
			const { isError, text } = await call('read_history', { exercise });
			expect(isError).toBe(true);
			expect(text).toBe(
				`exercise: There is no exercise with the ID "${exercise}". Find its ID with search_exercises`
			);
		}
	});

	test('gives an empty list for a known exercise that was never done', async () => {
		const hidden = addExercise(ann, 'Zercher Squat');
		updateCustomExercise(db, ann.id, hidden, { isHidden: true });

		for (const exercise of ['deadlift', hidden]) {
			const { data } = await call('read_history', { exercise });
			expect(data).toEqual({ sessions: [], hasMore: false });
		}
	});

	test('gives the sets of an unknown ID that is in their history', async () => {
		logWorkout(ann, 1, 1, [{ exercise: 'made-up' }]);

		const { data } = await call('read_history', { exercise: 'made-up' });
		expect(data.sessions[0].sets).toMatchObject([{ exercise: 'made-up', exerciseName: 'unknown' }]);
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

describe('tools that add something', () => {
	test.each([
		['create_exercise', zercherSquat],
		['log_workout', pushDay]
	])('%s is refused with Read only, which says why', async (name, args) => {
		await expect(call(name, args)).rejects.toMatchObject({
			requiredScope: PROPOSES,
			errorDescription: expect.stringMatching(
				/needs the access level Read and propose, and this connection has Read only\./
			)
		});
		expect(allHistory()).toEqual([]);
		expect((await call('search_exercises', { query: 'zercher' })).data.totalMatches).toBe(0);
	});

	test('leave the setup as it was', async () => {
		const before = currentRevision(db, ann.id);
		await add('create_exercise', zercherSquat);
		await add('log_workout', pushDay);

		expect(currentRevision(db, ann.id)).toEqual(before);
		expect(listRevisions(db, ann.id)).toHaveLength(1);
		expect(listProposals(db, ann.id)).toEqual([]);
	});

	test('refuse a requestId that is not a UUID in lowercase', async () => {
		for (const requestId of ['1', 'ABCDEF00-0000-4000-8000-000000000000']) {
			const { isError, text } = await add('log_workout', { ...pushDay, requestId });
			expect(isError).toBe(true);
			expect(text).toContain('requestId: Use a UUID in lowercase');
		}
	});
});

describe('create_exercise', () => {
	test("adds an exercise to the person's own, and returns its ID", async () => {
		const { data } = await add('create_exercise', zercherSquat);
		expect(data).toEqual({
			isRepeat: false,
			id: expect.stringMatching(/^custom-/),
			name: 'Zercher Squat'
		});

		const found = await call('search_exercises', { query: 'zercher' });
		expect(found.data.exercises).toEqual([
			{
				id: data.id,
				name: 'Zercher Squat',
				equipment: 'barbell',
				mainMuscles: ['quads'],
				secondaryMuscles: ['abs'],
				isCustom: true
			}
		]);
		expect((await call('search_exercises', { query: 'zercher' }, ben)).data.totalMatches).toBe(0);
	});

	test('adds nothing for a requestId it has had, and gives the first exercise', async () => {
		const first = await add('create_exercise', zercherSquat);
		const again = await add('create_exercise', { ...zercherSquat, name: 'Other' });
		expect(again.data).toEqual({ ...first.data, isRepeat: true });
		expect((await call('search_exercises', { query: 'other' })).data.totalMatches).toBe(0);

		// Another person's IDs are their own.
		expect((await add('create_exercise', zercherSquat, ben)).data.isRepeat).toBe(false);
	});

	test.each([
		[{ name: ' ' }, 'name: '],
		[{ equipment: 'sled' }, 'equipment: '],
		[{ mainMuscles: [] }, 'mainMuscles: '],
		[{ secondaryMuscles: ['quads'] }, 'secondaryMuscles[0]: Listed twice']
	])('refuses %o and names the field', async (change, message) => {
		const { isError, text } = await add('create_exercise', { ...zercherSquat, ...change });
		expect(isError).toBe(true);
		expect(text).toContain(message);
	});
});

describe('log_workout', () => {
	const bench = pushDay.exercises[0];
	const pieceOf = (type: string) => listEquipment(db, ann.id).find((piece) => piece.type === type)!;

	test('stores every field, on the date given', async () => {
		const bar = addEquipment(db, ann.id, {
			name: 'Garage bar',
			type: 'barbell',
			weights: { listKg: [20, 60] }
		});
		const { id: zercher } = (await add('create_exercise', zercherSquat)).data;
		const fullSet = {
			weightKg: 61.23496995,
			fullReps: 8,
			partialReps: 2,
			restPauseReps: 3,
			isWarmup: false,
			reachedFailure: true,
			completedAt: '2026-12-01T23:50:00+01:00'
		};
		const { data } = await add('log_workout', {
			...pushDay,
			startedAt: '2026-12-01T23:30:00+01:00',
			setupRevision: 1,
			exercises: [
				{
					exercise: 'barbell-bench-press',
					equipment: bar.id,
					sets: [{ weightKg: 20, fullReps: 10, isWarmup: true }, fullSet]
				},
				{ exercise: zercher, sets: [{ weightKg: 40, fullReps: 5 }] }
			]
		});

		const [session, ...others] = allHistory();
		expect(others).toEqual([]);
		expect(session).toMatchObject({
			id: data.sessionId,
			date: '2026-12-01',
			startedAt: '2026-12-01T22:30:00.000Z',
			setupDay: 'push'
		});
		const benchSet = {
			id: expect.any(String),
			sessionId: session.id,
			exercise: 'barbell-bench-press',
			equipment: bar.id,
			position: 1,
			setupRevision: 1
		};
		const simpleSet = { partialReps: 0, restPauseReps: 0, isWarmup: false, reachedFailure: false };
		expect(session.sets).toEqual([
			{
				...benchSet,
				...simpleSet,
				weightKg: 20,
				fullReps: 10,
				isWarmup: true,
				completedAt: '2026-12-01T22:30:00.000Z'
			},
			{ ...benchSet, ...fullSet, completedAt: '2026-12-01T22:50:00.000Z' },
			{
				...benchSet,
				...simpleSet,
				exercise: zercher,
				equipment: pieceOf('barbell').id,
				position: 2,
				weightKg: 40,
				fullReps: 5,
				completedAt: '2026-12-01T22:50:00.000Z'
			}
		]);
		expect(data).toMatchObject({
			isRepeat: false,
			date: '2026-12-01',
			setupRevision: 1,
			exercises: [
				{ position: 1, exerciseName: 'Barbell Bench Press', equipmentName: 'Garage bar' },
				{ position: 2, exerciseName: 'Zercher Squat', equipmentName: 'Barbell' }
			]
		});
		expect(data.exercises[0].sets).toHaveLength(2);
		expect(allHistory(ben)).toEqual([]);
	});

	test('fills in the time and revision, and keeps the sets in order', async () => {
		useSetup(ann, heavyDutyExampleSetup);
		const [setupDay] = Object.keys(heavyDutyExampleSetup.programme.days);
		const sets = [8, 7, 6].map((fullReps) => ({ weightKg: 60, fullReps }));
		await add('log_workout', { ...pushDay, setupDay, exercises: [{ ...bench, sets }] });

		const [session] = allHistory();
		expect(session.startedAt).toBe('2026-12-01T12:00:00.000Z');
		expect(session.sets.map(({ fullReps }) => fullReps)).toEqual([8, 7, 6]);
		expect(session.sets[0]).toMatchObject({ setupRevision: 2, completedAt: session.startedAt });
	});

	test('starts no later than the first set or the present', async () => {
		const early = { weightKg: 60, fullReps: 8, completedAt: '2026-12-01T07:00:00Z' };
		await add('log_workout', { ...pushDay, exercises: [{ ...bench, sets: [early] }] });
		expect(allHistory()[0].startedAt).toBe('2026-12-01T07:00:00.000Z');

		const today = new Date().toISOString().slice(0, 10);
		const { data } = await add('log_workout', { ...pushDay, requestId: uuid(3), date: today });
		expect(data.date).toBe(today);
		expect(Date.parse(data.startedAt)).toBeLessThanOrEqual(Date.now());
	});

	test('uses the equipment last used, then the first of the right type, then none', async () => {
		const spare = addEquipment(db, ann.id, {
			name: 'Spare bar',
			type: 'barbell',
			weights: { listKg: [20] }
		});
		const equipmentUsed = async (number: number, equipment?: string) => {
			const { data } = await add('log_workout', {
				...pushDay,
				requestId: uuid(number),
				date: `2026-12-${number}`,
				exercises: [{ ...bench, equipment }]
			});
			return data.exercises[0].equipment;
		};
		const barbell = pieceOf('barbell').id;
		expect(await equipmentUsed(11)).toBe(barbell);
		expect(await equipmentUsed(12, spare.id)).toBe(spare.id);
		expect(await equipmentUsed(13)).toBe(spare.id);
		removeEquipment(db, ann.id, spare.id);
		expect(await equipmentUsed(14)).toBe(barbell);
		removeEquipment(db, ann.id, barbell);
		expect(await equipmentUsed(15)).toBe('none');
	});

	test('makes the same IDs for a requestId as it always has', async () => {
		const { data } = await add('log_workout', pushDay);

		expect(data.sessionId).toBe('b3770892-7876-8779-89a8-a2642404a404');
		expect(allHistory()[0].sets[0].id).toBe('430da6ac-eafc-86bd-8d52-43803d6de4c1');
	});

	test('adds nothing for a requestId it has had, and gives the first result', async () => {
		const equipment = pieceOf('barbell').id;
		const workout = { ...pushDay, exercises: [{ ...bench, equipment }] };
		const first = await add('log_workout', workout);
		const [{ sets }] = allHistory();
		editSet(db, ann.id, {
			id: uuid(9),
			editedAt: '2026-12-02T00:00:00.000Z',
			isRemoved: false,
			set: { ...sets[0], fullReps: 12 }
		});
		removeEquipment(db, ann.id, equipment);
		const stored = allHistory();

		for (const repeat of [workout, { ...workout, date: '2026-12-05' }]) {
			const again = await add('log_workout', repeat);
			expect(again.data).toEqual({ ...first.data, isRepeat: true });
		}
		expect(allHistory()).toEqual(stored);

		// Another person's IDs are their own.
		expect((await add('log_workout', pushDay, ben)).data.isRepeat).toBe(false);
	});

	test('stores nothing if a set fails partway through', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		db.$client.exec(
			`CREATE TRIGGER fail_second BEFORE INSERT ON workout_sets WHEN NEW.full_reps = 7
			BEGIN SELECT RAISE(ABORT, 'broken'); END`
		);
		const sets = [8, 7].map((fullReps) => ({ weightKg: 60, fullReps }));
		const { isError } = await add('log_workout', { ...pushDay, exercises: [{ ...bench, sets }] });
		expect(isError).toBe(true);
		expect(allHistory()).toEqual([]);
	});

	test('refuses an exercise that is unknown or belongs to someone else', async () => {
		for (const exercise of ['made-up', addExercise(ben, 'Zercher Squat')]) {
			const { isError, text } = await add('log_workout', {
				...pushDay,
				exercises: [bench, { ...bench, exercise }]
			});
			expect(isError).toBe(true);
			expect(text).toContain(
				`exercises[1].exercise: There is no exercise with the ID "${exercise}"`
			);
			expect(text).toContain('search_exercises');
			expect(text).toContain('create_exercise');
		}
		expect(allHistory()).toEqual([]);
	});

	const withSet = (values: object) => ({
		exercises: [{ ...bench, sets: [{ ...bench.sets[0], ...values }] }]
	});
	test.each([
		[{ date: '2026-02-30' }, 'date: Use a real date'],
		[{ date: '2999-01-01' }, "date: This day hasn't come yet"],
		[{ startedAt: '2026-12-01T18:00:00' }, 'startedAt: Use a time with its offset'],
		[{ startedAt: '2026-12-04T18:00:00Z' }, "startedAt: This doesn't fit a workout on 2026-12-01"],
		[{ setupDay: 'arms' }, 'setupDay: Use a day from revision 1: push, pull, legs'],
		[{ setupRevision: 7 }, 'setupRevision: There is no such revision'],
		[{ exercises: [] }, 'exercises: Give at least one exercise'],
		[{ exercises: [{ ...bench, sets: [] }] }, 'exercises.0.sets: Give at least one set'],
		[{ exercises: [{ ...bench, equipment: 'gone' }] }, 'exercises[0].equipment: They have no'],
		[withSet({ weightKg: -1 }), 'exercises.0.sets.0.weightKg: Use a weight in kg'],
		[withSet({ fullReps: 7.5 }), 'exercises.0.sets.0.fullReps: Use a whole number'],
		[withSet({ completedAt: '2026-12-08T18:00:00Z' }), 'exercises[0].sets[0].completedAt: This'],
		[
			{ startedAt: '2026-12-01T18:00:00Z', ...withSet({ completedAt: '2026-12-01T17:00:00Z' }) },
			'exercises[0].sets[0].completedAt: This is before startedAt'
		]
	])('refuses %o, names the field and stores nothing', async (change, message) => {
		const { isError, text } = await add('log_workout', { ...pushDay, ...change });
		expect(isError).toBe(true);
		expect(text).toContain(message);
		expect(allHistory()).toEqual([]);
	});

	const setAt = (completedAt?: string) => ({ ...bench.sets[0], completedAt });

	test.each([
		[
			'in the same exercise',
			[[setAt('2026-12-01T18:10:00Z'), setAt(), setAt('2026-12-01T18:05:00Z')]],
			'exercises[0].sets[2].completedAt: This is earlier than exercises[0].sets[0].completedAt.'
		],
		[
			'in an earlier exercise',
			[[setAt('2026-12-01T18:10:00Z'), setAt()], [setAt('2026-12-01T18:05:00Z')]],
			'exercises[1].sets[0].completedAt: This is earlier than exercises[0].sets[0].completedAt.'
		],
		[
			'as a moment, though later as text',
			[[setAt('2026-12-01T18:00:00Z'), setAt('2026-12-01T18:30:00+01:00')]],
			'exercises[0].sets[1].completedAt: This is earlier than exercises[0].sets[0].completedAt.'
		]
	])('refuses a time that runs backwards %s', async (_, setsOfExercises, message) => {
		const exercises = setsOfExercises.map((sets) => ({ ...bench, sets }));
		const { isError, text } = await add('log_workout', { ...pushDay, exercises });
		expect(isError).toBe(true);
		expect(text).toContain(message);
		expect(text).toContain('in the order they were done, or correct the times');
		expect(allHistory()).toEqual([]);
	});

	test('accepts equal times, left-out times and offsets that only look backwards', async () => {
		const sets = [
			setAt('2026-12-01T19:00:00+01:00'),
			setAt(),
			setAt('2026-12-01T18:00:00Z'),
			setAt('2026-12-01T17:30:00-01:00')
		];
		const { isError } = await add('log_workout', { ...pushDay, exercises: [{ ...bench, sets }] });
		expect(isError).toBe(false);
		expect(allHistory()[0].sets).toHaveLength(4);
	});

	test('names every field to fix at once', async () => {
		const { text } = await add('log_workout', {
			...pushDay,
			setupDay: 'arms',
			exercises: [{ ...bench, exercise: 'made-up' }]
		});
		expect(text).toContain('setupDay: ');
		expect(text).toContain('exercises[0].exercise: ');
	});
});

describe('propose_change', () => {
	test('saves a proposal, and says what it changes and that the person must approve it', async () => {
		const { isError, text, data } = await propose(fasterSetup());

		expect(isError).toBe(false);
		const saved = readProposal(db, ann.id, data.proposalId)!;
		expect(saved).toMatchObject({ status: 'waiting', baseRevision: 1, setup: fasterSetup() });
		expect(data.isRepeat).toBe(false);
		expect(data.changes).toEqual(saved.changes);
		expect(data.changes).toHaveLength(1);
		expect(data.nextStep).toMatch(/they have to approve it themselves .* in Ironaut/);
		expect(JSON.parse(text)).toEqual(data);
		expect(listProposals(db, ben.id)).toEqual([]);
	});

	test('is refused with Read only, which says why', async () => {
		const args = { requestId: uuid(1), setup: fasterSetup(), baseRevision: 1 };
		await expect(call('propose_change', args)).rejects.toMatchObject({
			requiredScope: PROPOSES,
			errorDescription: expect.stringContaining('needs the access level Read and propose')
		});
		expect(listProposals(db, ann.id)).toEqual([]);
	});

	test.each([1, 3])(
		'refuses revision %i when 2 is current, and gives the current setup',
		async (baseRevision) => {
			useSetup(ann, heavyDutyExampleSetup);

			const { isError, text } = await propose(fiveByFiveExampleSetup, baseRevision);

			expect(isError).toBe(true);
			const [message, current] = text.split('\n');
			expect(message).toContain('send it with baseRevision 2');
			expect(JSON.parse(current)).toEqual({ revision: 2, setup: heavyDutyExampleSetup });
			expect(listProposals(db, ann.id)).toHaveLength(1);
		}
	);

	test("refuses an invalid setup with all of the validator's errors", async () => {
		const wrongFormat = { ...defaultSetup, name: '', extra: true };
		const wrongNames = structuredClone(defaultSetup);
		wrongNames.programme.rotation.push('arms');
		wrongNames.programme.days.push.exercises[0].exercise = addExercise(ben, 'Zercher Squat');

		for (const setup of [wrongFormat, wrongNames]) {
			const validation = validateSetup(setup, userExerciseIds(db, ann.id));
			const errors = validation.ok ? [] : validation.errors;
			expect(errors).toHaveLength(2);

			const { isError, text } = await propose(setup);
			expect(isError).toBe(true);
			expect(text.split('\n').slice(1)).toEqual(
				errors.map(({ path, message }) => `${path}: ${message}`)
			);
		}
		expect(listProposals(db, ann.id)).toEqual([]);
	});

	test('names the field when the setup is sent as text or the revision is missing', async () => {
		const { isError, text } = await call(
			'propose_change',
			{ requestId: uuid(1), setup: JSON.stringify(defaultSetup) },
			ann,
			PROPOSES
		);
		expect(isError).toBe(true);
		expect(text).toContain('setup: Send the whole setup as a JSON object, not as text');
		expect(text).toContain('baseRevision: ');
	});

	test.each([
		['is missing', undefined, 'requestId: Send a new UUID'],
		['is not a UUID', 'my-request', 'requestId: Use a UUID in lowercase'],
		['has capitals', 'ABCDEF00-0000-4000-8000-000000000001', 'requestId: Use a UUID in lowercase']
	])('refuses a call whose requestId %s', async (_, requestId, message) => {
		const args = { requestId, setup: fasterSetup(), baseRevision: 1 };
		const { isError, text } = await add('propose_change', args);
		expect(isError).toBe(true);
		expect(text).toContain(message);
		expect(listProposals(db, ann.id)).toEqual([]);
	});

	test('adds nothing for a requestId it has had, and gives the first proposal', async () => {
		const first = await propose(fasterSetup(), 1, ann, uuid(1));
		const stored = readProposal(db, ann.id, first.data.proposalId);

		for (const [setup, baseRevision] of [
			[fasterSetup(), 1],
			[heavyDutyExampleSetup, 1],
			[{ name: 'Invalid' }, 7]
		] as const) {
			const again = await propose(setup, baseRevision, ann, uuid(1));
			expect(again.data).toEqual({ ...first.data, isRepeat: true });
		}
		expect(listProposals(db, ann.id)).toHaveLength(1);
		expect(readProposal(db, ann.id, first.data.proposalId)).toEqual(stored);
	});

	test.each([
		['approved', approveProposal],
		['rejected', rejectProposal]
	] as const)('gives the first proposal again after it was %s', async (status, decide) => {
		const first = await propose(fasterSetup(), 1, ann, uuid(1));
		decide(db, signedInDevice(db, ann).cookies, first.data.proposalId);

		const again = await propose(fasterSetup(), 1, ann, uuid(1));

		expect(again.isError).toBe(false);
		expect(again.data).toEqual({
			...first.data,
			isRepeat: true,
			nextStep: expect.stringContaining(`already ${status}`)
		});
		expect(again.data.nextStep).not.toMatch(/waiting|nothing has changed|have to approve/i);
		expect(listProposals(db, ann.id)).toHaveLength(1);
	});

	test('says that a repeated proposal is out of date once another was approved', async () => {
		const first = await propose(fasterSetup(), 1, ann, uuid(1));
		useSetup(ann, heavyDutyExampleSetup);

		const again = await propose(fasterSetup(), 1, ann, uuid(1));

		expect(again.data).toEqual({
			...first.data,
			isRepeat: true,
			nextStep: expect.stringContaining("can't be approved any more")
		});
	});

	test('adds a proposal for each requestId, even if the setups are identical', async () => {
		const first = await propose(fasterSetup(), 1, ann, uuid(1));
		const second = await propose(fasterSetup(), 1, ann, uuid(2));
		expect(second.data.isRepeat).toBe(false);
		expect(second.data.proposalId).not.toBe(first.data.proposalId);
		expect(listProposals(db, ann.id)).toHaveLength(2);
	});

	test("keeps each person's requestIds apart", async () => {
		const anns = await propose(fasterSetup(), 1, ann, uuid(1));
		const bens = await propose(heavyDutyExampleSetup, 1, ben, uuid(1));
		expect(bens.data.isRepeat).toBe(false);

		const again = await propose(fasterSetup(), 1, ann, uuid(1));
		expect(again.data).toEqual({ ...anns.data, isRepeat: true });
		expect(listProposals(db, ben.id)).toHaveLength(1);
	});

	test('takes the requestId of a refused call again', async () => {
		expect((await propose({ name: 'Invalid' }, 1, ann, uuid(1))).isError).toBe(true);

		const corrected = await propose(fasterSetup(), 1, ann, uuid(1));

		expect(corrected.data.isRepeat).toBe(false);
		expect(listProposals(db, ann.id)).toHaveLength(1);
	});
});

describe('preview_change', () => {
	test('replays an imported workout whose day is not in the setup', async () => {
		importFromStrong(ann, 'Hotel gym');
		const { proposalId } = (await propose(fasterSetup())).data;

		const { isError, data } = await call('preview_change', { proposalId }, ann);

		expect(isError).toBe(false);
		expect(data).toMatchObject({ outcome: 'targetsDiffer', sessionCount: 2 });
	});

	test('replays history that includes an unplanned workout', async () => {
		const threeSets = [{}, {}, {}].map(() => ({ weightKg: 32, fullReps: 6 }));
		logWorkout(ann, 1, 1, threeSets);
		logWorkout(ann, 2, 3, threeSets, UNPLANNED_WORKOUT_DAY);
		const { proposalId } = (await propose(fasterSetup())).data;

		const { isError, data } = await call('preview_change', { proposalId }, ann);

		expect(isError).toBe(false);
		expect(data.sessionCount).toBe(2);
	});

	/** Two workouts, the first with every set at the bottom of the rep range. */
	function trainTwice(user: User) {
		const { id: equipment } = addEquipment(db, user.id, {
			name: 'Gym bar',
			type: 'barbell',
			weights: { listKg: [32, 34] }
		});
		const threeSets = Array.from({ length: 3 }, () => ({ equipment, weightKg: 32 }));
		logWorkout(user, 1, 1, threeSets);
		logWorkout(user, 2, 3, threeSets);
	}

	test.each(ACCESS_LEVELS)('gives the replay in kg with $label', async ({ scope }) => {
		setWeightUnit(db, ann.id, 'lb');
		trainTwice(ann);
		const { proposalId } = (await propose(fasterSetup())).data;

		const { data } = await call('preview_change', { proposalId }, ann, scope);

		expect(data).toEqual({
			outcome: 'targetsDiffer',
			summary: '1 target would have changed in the last 2 sessions.',
			sessionCount: 2,
			differences: [
				'Barbell Bench Press on 3 Dec 2026: this would have set 34 kg for 6 reps instead of 32 kg for 9 reps, and shown the message "weightUp" instead of no message.'
			],
			newExercises: [expect.stringContaining('Barbell Bench Press on 1 Dec 2026')],
			notCompared: []
		});
	});

	test("refuses another person's proposal just as one that does not exist", async () => {
		const { proposalId } = (await propose(fasterSetup())).data;

		for (const [user, id] of [
			[ben, proposalId],
			[ann, 99]
		] as const) {
			const { isError, text } = await call('preview_change', { proposalId: id }, user);
			expect(isError).toBe(true);
			expect(text).toContain(`proposalId: This person has no proposal ${id}.`);
		}
	});
});

test('an agent can write a Heavy Duty programme, which the person then approves', async () => {
	const ask = async (name: string, args: object = {}) =>
		(await call(name, args, ann, PROPOSES)).data;

	const { examples } = await ask('get_schema');
	const { setup } = examples.find(({ about }: { about: string }) => about.includes('Heavy Duty'));
	const { revision } = await ask('get_setup');
	const { exercises } = await ask('search_exercises', { query: 'incline dumbbell bench' });
	setup.name = 'Mentzer';
	setup.programme.minRestDays = 3;
	setup.programme.days.push.exercises[0].exercise = exercises[0].id;

	const proposed = await ask('propose_change', {
		requestId: uuid(1),
		setup,
		baseRevision: revision
	});
	expect(proposed.changes).toContain('Setup name: "Push, Pull, Legs" becomes "Mentzer"');
	const preview = await ask('preview_change', { proposalId: proposed.proposalId });
	expect(preview.outcome).toBe('noHistory');
	expect((await ask('get_setup')).setup).toEqual(defaultSetup);

	// The person, signed in to Ironaut.
	const approved = approveProposal(db, signedInDevice(db, ann).cookies, proposed.proposalId);

	expect(approved).toHaveProperty('current');
	expect(await ask('get_setup')).toMatchObject({ revision: 2, setup });
});
