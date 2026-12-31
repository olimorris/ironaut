import { isHttpError } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { User } from '#lib/server/auth/accounts.ts';
import { addAccount, Device } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { addSession, addSet, readHistory } from '#lib/server/history/index.ts';
import { currentRevision } from '#lib/server/setups/index.ts';
import { setWeightUnit } from '#lib/server/weight/unit.ts';
import type { WorkoutSession, WorkoutSet } from '#lib/history/index.ts';
import { actions, load as loadWorkout } from './[session]/+page.server.ts';
import WorkoutPage from './[session]/+page.svelte';
import { load as loadList } from './+page.server.ts';
import ListPage from './+page.svelte';
import type { PageData as ListData } from './$types';

let db: Db;
let ann: User;
let ben: User;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), refreshAll: vi.fn() }));

beforeEach(async () => {
	db = createTestDb();
	ann = await addAccount(db, 'Ann');
	ben = await addAccount(db, 'Ben');
});

const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

const earlier: WorkoutSession = {
	id: uuid(1),
	date: '2026-12-28',
	startedAt: '2026-12-28T10:00:00.000Z',
	setupDay: 'gone'
};
const later: WorkoutSession = { ...earlier, id: uuid(2), date: '2026-12-30' };
later.startedAt = '2026-12-30T10:00:00.000Z';

function workoutSet(number: number, changes: Partial<WorkoutSet> = {}): WorkoutSet {
	return {
		id: uuid(100 + number),
		sessionId: earlier.id,
		exercise: 'no-such-exercise',
		equipment: 'barbell',
		position: 1,
		weightKg: 60,
		fullReps: 8,
		partialReps: 0,
		restPauseReps: 0,
		isWarmup: false,
		reachedFailure: false,
		setupRevision: 1,
		completedAt: `2026-12-28T10:0${number}:00.000Z`,
		...changes
	};
}

function store(userId: number, ...sets: WorkoutSet[]) {
	addSession(db, userId, earlier);
	addSession(db, userId, later);
	for (const set of sets) addSet(db, userId, set);
}

const locals = (user: User) => ({ user });

const openList = async (user: User, query = ''): Promise<ListData> =>
	(await loadList({
		locals: locals(user),
		url: new URL(`http://localhost/history${query}`)
	} as never)) as ListData;

const openWorkout = async (user: User, session = earlier.id) =>
	(await loadWorkout({ locals: locals(user), params: { session } } as never))!;

const listHtml = async (user: User, query = '') =>
	render(ListPage, { props: { data: await openList(user, query) } as never }).body;

const workoutHtml = async (user: User) =>
	render(WorkoutPage, { props: { data: await openWorkout(user) } as never }).body;

/** Sends a form on a workout's page. */
const send = (
	user: User,
	action: keyof typeof actions,
	form: Record<string, string>,
	session = earlier.id
) =>
	actions[action]({
		locals: locals(user),
		params: { session },
		request: new Device().event(`/history/${session}?/${action}`, form).request
	} as never);

/** The fields as the panel would send them for `workoutSet(1)`. */
const fields = {
	setId: uuid(101),
	unit: 'kg',
	weight: '60',
	fullReps: '8',
	partialReps: '0',
	restPauseReps: '0'
};

const storedSets = (user: User) =>
	readHistory(db, user.id, { from: '0000-01-01', to: '9999-12-31' }).flatMap(({ sets }) => sets);

const isNotFound = (error: unknown) => isHttpError(error, 404);

describe('the list', () => {
	test('says there are no workouts yet, and links to Today', async () => {
		addSession(db, ann.id, earlier);

		const body = await listHtml(ann);

		expect(body).toContain('No workouts yet.');
		expect(body).toMatch(/<a[^>]*href="\/"/);
	});

	test('has the newest workout first, with its date and exercises', async () => {
		store(ann.id, workoutSet(1), workoutSet(2, { sessionId: later.id }));

		const { workouts } = await openList(ann);
		const body = await listHtml(ann);

		expect(workouts.map(({ id }) => id)).toEqual([later.id, earlier.id]);
		expect(body).toContain('Mon, 28 Dec 2026');
		expect(body).toContain('Unknown exercise');
		expect(body).toContain(`href="/history/${later.id}"`);
	});

	test("names the day from the setup, or shows its key if the setup doesn't have it", async () => {
		const [key, day] = Object.entries(currentRevision(db, ann.id).setup.programme.days)[0];
		store(ann.id, workoutSet(1), workoutSet(2, { sessionId: later.id }));
		addSession(db, ann.id, { ...earlier, id: uuid(3), setupDay: key });
		addSet(db, ann.id, workoutSet(3, { sessionId: uuid(3) }));

		const { workouts } = await openList(ann);

		expect(workouts.map(({ dayName }) => dayName).sort()).toEqual(
			[day.name, 'gone', 'gone'].sort()
		);
	});

	test("never shows another person's workouts", async () => {
		store(ann.id, workoutSet(1));

		expect((await openList(ben)).workouts).toEqual([]);
		await expect(openWorkout(ben)).rejects.toSatisfy(isNotFound);
	});

	test("filtered to one exercise, lists that exercise's sets", async () => {
		store(
			ann.id,
			workoutSet(1, { exercise: 'squat-x', weightKg: 100 }),
			workoutSet(2),
			workoutSet(3, { sessionId: later.id })
		);

		const { workouts } = await openList(ann, '?exercise=squat-x');
		const body = await listHtml(ann, '?exercise=squat-x');

		expect(workouts.map(({ id }) => id)).toEqual([earlier.id]);
		expect(body).toContain('100 kg × 8 reps');
		expect(body).not.toContain('60 kg');
	});
});

describe('a workout', () => {
	test("shows every part of a set, in the person's unit", async () => {
		store(
			ann.id,
			workoutSet(1, {
				partialReps: 2,
				restPauseReps: 1,
				isWarmup: true,
				reachedFailure: true
			})
		);
		setWeightUnit(db, ann.id, 'lb');

		const body = await workoutHtml(ann);

		expect(body).toContain('132.28 lb × 8 reps');
		expect(body).toContain('2 partials · 1 rest-pause rep · Warm-up · Reached failure');
	});

	test('a corrected set can be undone', async () => {
		store(ann.id, workoutSet(1));

		const result = await send(ann, 'correct', { ...fields, fullReps: '10', isWarmup: 'on' });
		expect(storedSets(ann)).toEqual([workoutSet(1, { fullReps: 10, isWarmup: true })]);

		const { previous } = result as { previous: object };
		await send(ann, 'undo', { previous: JSON.stringify(previous) });

		expect(storedSets(ann)).toEqual([workoutSet(1)]);
	});

	test('a removed set can be undone', async () => {
		store(ann.id, workoutSet(1));

		const result = await send(ann, 'remove', { setId: uuid(101) });
		expect(storedSets(ann)).toEqual([]);

		const { previous } = result as { previous: object };
		await send(ann, 'undo', { previous: JSON.stringify(previous) });

		expect(storedSets(ann)).toEqual([workoutSet(1)]);
	});

	test('a weight typed in lb is stored in kg', async () => {
		store(ann.id, workoutSet(1));

		await send(ann, 'correct', { ...fields, unit: 'lb', weight: '100' });

		expect(storedSets(ann)[0].weightKg).toBeCloseTo(45.359237);
	});

	test('an untouched weight field keeps the exact stored weight', async () => {
		store(ann.id, workoutSet(1, { weightKg: 60 }));

		// 60 kg shows as 132.28 lb, which converts back to slightly more than 60 kg.
		await send(ann, 'correct', { ...fields, unit: 'lb', weight: '132.28', fullReps: '9' });

		expect(storedSets(ann)[0]).toMatchObject({ weightKg: 60, fullReps: 9 });
	});

	test.each([
		['weight', '', 'weightKg'],
		['weight', 'heavy', 'weightKg'],
		['fullReps', '', 'fullReps'],
		['partialReps', '1.5', 'partialReps']
	])('refuses %s typed as %j', async (field, typed, problem) => {
		store(ann.id, workoutSet(1));

		const result = await send(ann, 'correct', { ...fields, [field]: typed });

		expect(result).toMatchObject({ status: 400, data: { problems: { [problem]: /./ } } });
		expect(storedSets(ann)).toEqual([workoutSet(1)]);
	});

	test("another person's set can't be changed", async () => {
		store(ann.id, workoutSet(1));

		await expect(send(ben, 'remove', { setId: uuid(101) })).rejects.toSatisfy(isNotFound);

		expect(storedSets(ann)).toEqual([workoutSet(1)]);
	});
});
