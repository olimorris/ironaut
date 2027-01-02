// The one-page screen's current set, as the pane beside the list takes it. The rest of what the screen
// does is tested in `open-workout.test.ts`.

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ACCOUNT_HEADER } from '#lib/offline/format.ts';
import type { User } from '#lib/server/auth/accounts.ts';
import { addAccount } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { listEquipment } from '#lib/server/equipment/index.ts';
import { addSession, addSet } from '#lib/server/history/index.ts';
import { defaultSetup, type Setup } from '#lib/setup/index.ts';
import { load as loadWorkout } from '../../routes/workout/+page.server.ts';
import type { WorkoutData } from './active-workout.svelte.ts';
import { FOCUS, OnePageWorkout } from './one-page.svelte.ts';
import { loadWorkouts, workoutsSaved, WorkoutStorage } from './storage.ts';
import { startOpenWorkout } from './today.ts';

let db: Db;
let ann: User;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 31, 12) });
	db = createTestDb();
	ann = await addAccount(db, 'Ann');
	const entries = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => entries.get(key) ?? null,
		setItem: (key: string, value: string) => void entries.set(key, value),
		removeItem: (key: string) => void entries.delete(key),
		key: (index: number) => [...entries.keys()][index] ?? null,
		get length() {
			return entries.size;
		}
	});
	vi.stubGlobal('addEventListener', vi.fn());
	vi.stubGlobal('removeEventListener', vi.fn());
	vi.stubGlobal('indexedDB', new IDBFactory());
	// The server says whose device it is before anything private is saved.
	vi.stubGlobal(
		'fetch',
		async () => new Response('ok', { headers: { [ACCOUNT_HEADER]: String(ann.id) } })
	);
	await loadWorkouts();
	return async () => {
		await workoutsSaved();
		vi.useRealTimers();
		vi.unstubAllGlobals();
	};
});

const BENCH = 'barbell-bench-press';
const storage = () => new WorkoutStorage(ann.id);

/** A Push day on the one-page screen. */
async function openPage(setup: Setup = defaultSetup) {
	startOpenWorkout(storage(), { setup, revision: 2 }, 'push', new Date());
	await workoutsSaved();
	await loadWorkouts();
	const data = structuredClone(
		await loadWorkout({ locals: { user: ann } } as never)
	) as unknown as WorkoutData;
	return new OnePageWorkout(storage(), storage().readWorkout()!, data, () => {});
}

const rowsOf = (page: OnePageWorkout) => page.exercises.flatMap(({ rows }) => rows);
const currentRow = (page: OnePageWorkout) => rowsOf(page).find(({ isCurrent }) => isCurrent)!;

function giveStartingWeights(page: OnePageWorkout, weight = '60') {
	for (const { key } of page.exercises) {
		page.typeStartingWeight(key, weight);
		page.giveStartingWeight(key);
	}
}

function swapFirstExercise(page: OnePageWorkout, exerciseId: string) {
	page.showPanel({ kind: 'swap', key: page.exercises[0].key });
	page.swapExercise(exerciseId);
}

describe('the current set', () => {
	test('is the current row, with its type and place, exercise and target', async () => {
		const page = await openPage();
		giveStartingWeights(page);

		expect(page.currentSet).toMatchObject({
			id: currentRow(page).id,
			typeAndPlace: 'Warm-up, set 1 of 3',
			exerciseName: 'Barbell Bench Press',
			targetReason: 'Aim for 60 kg × 6.',
			note: null,
			lastResult: null,
			problem: null
		});
		for (let tick = 0; tick < 5; tick++) page.tickCurrentSet();
		expect(page.currentSet!.typeAndPlace).toBe('Working set, set 3 of 3');
	});

	test('names a set to failure, and shows the note and last result', async () => {
		const startedAt = '2026-12-29T10:00:00.000Z';
		const session = { id: crypto.randomUUID(), date: '2026-12-29', startedAt, setupDay: 'push' };
		addSession(db, ann.id, session);
		addSet(db, ann.id, {
			id: crypto.randomUUID(),
			sessionId: session.id,
			exercise: BENCH,
			equipment: listEquipment(db, ann.id).find(({ type }) => type === 'barbell')!.id,
			position: 1,
			weightKg: 60,
			fullReps: 8,
			partialReps: 0,
			restPauseReps: 0,
			isWarmup: false,
			reachedFailure: false,
			setupRevision: 1,
			completedAt: startedAt
		});
		const setup: Setup = structuredClone(defaultSetup);
		const [bench] = setup.programme.days.push.exercises;
		setup.programme.days.push.exercises = [{ ...bench, warmup: undefined, note: 'Seat height 5' }];
		const page = await openPage(setup);
		page.showPanel({ kind: 'set', setId: page.currentSet!.id });
		page.chooseType('toFailure');

		expect(page.currentSet).toMatchObject({
			typeAndPlace: 'Set to failure, set 1 of 3',
			note: 'Seat height 5',
			lastResult: '60 kg × 8'
		});
	});

	test('shows a change made to it in the row, and one made in the row', async () => {
		const page = await openPage();
		giveStartingWeights(page);
		const { id } = page.currentSet!;

		page.setWeight(id, page.currentSet!.weightStepper.nextUp);
		page.setReps(id, page.currentSet!.repsStepper.nextUp);
		expect(currentRow(page)).toMatchObject({ weight: '32.5', reps: '9' });

		page.typeWeight(id, '100');
		page.typeReps(id, '4');
		expect(page.currentSet!.weightStepper.value).toBe(100);
		expect(page.currentSet!.repsStepper.value).toBe(4);
		expect(page.currentSet!.load).toMatchObject({ platesPerSide: { platesPerSideKg: [25, 15] } });
	});

	test('has no next weight past the last one the equipment has', async () => {
		const page = await openPage();
		swapFirstExercise(page, 'machine-chest-press');
		giveStartingWeights(page, '20');
		const { weightsKg } = page.currentSet!.load!;

		page.setWeight(page.currentSet!.id, weightsKg!.at(-1)!);
		expect(page.currentSet!.weightStepper.nextUp).toBeNull();
		page.setWeight(page.currentSet!.id, weightsKg![0]);
		expect(page.currentSet!.weightStepper.nextDown).toBeNull();
	});

	test.each([
		['a barbell', BENCH, { equipment: 'barbell', platesPerSide: expect.anything() }],
		['a dumbbell', 'dumbbell-bench-press', { equipment: 'dumbbell', weightKg: 10 }],
		['a stack', 'machine-chest-press', { equipment: 'machine', weightsKg: expect.any(Array) }],
		['bodyweight', 'push-up', { equipment: 'bodyweight' }]
	])('has the picture of %s', async (_, exerciseId, load) => {
		const page = await openPage();
		if (exerciseId !== BENCH) swapFirstExercise(page, exerciseId);
		giveStartingWeights(page, '20');

		expect(page.currentSet!.load).toMatchObject(load);
	});

	test('has no picture with no weight, and stays current with the row’s problem', async () => {
		const page = await openPage();
		const { id, load } = page.currentSet!;
		expect(load).toBeNull();

		page.tickCurrentSet();

		expect(page.currentSet).toMatchObject({ id, problem: currentRow(page).problem });
		expect(page.currentSet!.problem).toContain('Enter a weight');
	});

	test('moves on, with a rest, as its row is ticked, and back as it is unticked', async () => {
		const page = await openPage();
		giveStartingWeights(page);
		for (let tick = 0; tick < 3; tick++) page.tickCurrentSet();
		expect(page.restTimeLeft).toBeNull();
		const first = page.currentSet!.id;

		page.tickCurrentSet();
		expect(page.restTimeLeft).toBe('2:00');
		expect(page.currentSet!.id).not.toBe(first);

		page.toggleDone(first);
		expect(page.currentSet!.id).toBe(first);
		expect(page.restTimeLeft).toBeNull();
	});

	test('is null once every set is done', async () => {
		const page = await openPage();
		giveStartingWeights(page);
		for (let tick = 0; tick < rowsOf(page).length; tick++) page.tickCurrentSet();

		expect(page.currentSet).toBeNull();
		expect(page.isEverySetDone).toBe(true);
		expect(page.progress).toBe('All sets done');
	});
});

describe('with no set to do', () => {
	/** Ticks every set left, in the page's order. */
	const tickAll = (page: OnePageWorkout) => {
		while (page.currentSet) page.tickCurrentSet();
	};

	test('is nothing while there is a set to do', async () => {
		const page = await openPage();

		expect(page.nothingToDo).toBeNull();
	});

	test('has the best working set of each exercise, and the last exercise to add to', async () => {
		const page = await openPage();
		giveStartingWeights(page);
		const [first] = page.exercises;
		const [warmup, , , lighter, heavier, toFailure] = first.rows;
		page.setWeight(warmup.id, 100);
		page.setWeight(lighter.id, 70);
		page.setReps(lighter.id, 12);
		page.setWeight(heavier.id, 80);
		page.setReps(heavier.id, 4);
		page.showPanel({ kind: 'set', setId: toFailure.id });
		page.chooseType('toFailure');
		page.setWeight(toFailure.id, 80);
		page.setReps(toFailure.id, 5);
		tickAll(page);

		const last = page.exercises.at(-1)!;
		expect(page.nothingToDo).toMatchObject({
			heading: 'All sets done',
			lastExercise: { key: last.key, name: last.name }
		});
		expect(page.nothingToDo!.bestSets.map(({ name }) => name)).toEqual(
			page.exercises.map(({ name }) => name)
		);
		expect(page.nothingToDo!.bestSets[0]).toEqual({
			key: first.key,
			name: first.name,
			result: '80 × 5'
		});
	});

	test('leaves out an exercise with only warm-ups done, and writes no weight as reps', async () => {
		const page = await openPage();
		swapFirstExercise(page, 'push-up');
		giveStartingWeights(page, '0');
		const [pushUp, second] = page.exercises;
		for (const row of second.rows.filter(({ type }) => type !== 'warmup')) {
			page.showPanel({ kind: 'set', setId: row.id });
			page.remove();
		}
		tickAll(page);

		const { bestSets } = page.nothingToDo!;
		expect(bestSets.map(({ key }) => key)).not.toContain(second.key);
		expect(bestSets[0]).toMatchObject({
			key: pushUp.key,
			result: expect.stringMatching(/^\d+ reps$/)
		});
	});

	test('invites the first exercise when there are none', async () => {
		const page = await openPage();
		for (const { key } of page.exercises) {
			page.showPanel({ kind: 'exercise', key });
			page.remove();
		}

		expect(page.nothingToDo).toEqual({
			heading: 'Add your first exercise',
			bestSets: [],
			lastExercise: null
		});
	});

	test('says there are no sets when the exercises have none', async () => {
		const page = await openPage();
		for (const { id } of rowsOf(page)) {
			page.showPanel({ kind: 'set', setId: id });
			page.remove();
		}

		expect(page.nothingToDo).toMatchObject({ heading: 'No sets yet', bestSets: [] });
		expect(page.nothingToDo!.lastExercise).not.toBeNull();
	});

	test('sends the focus to the pane after its button added an exercise', async () => {
		const page = await openPage();
		giveStartingWeights(page);
		tickAll(page);

		page.showPanel({ kind: 'add', fromPane: true });
		page.addExercise(BENCH);

		expect(page.focusRequest).toEqual({ target: FOCUS.currentSetHeading });
	});
});

describe('the rest shown for an exercise', () => {
	const [bench, press] = defaultSetup.programme.days.push.exercises;

	/** A Push day of these exercises. The bench press keeps its warm-ups, which have no rest. */
	function pushOf(...changes: Partial<typeof bench>[]) {
		const setup: Setup = structuredClone(defaultSetup);
		setup.programme.days.push.exercises = changes.map((change, index) => ({
			...[bench, press][index],
			...change
		}));
		return openPage(setup);
	}
	const restsShown = (page: OnePageWorkout) => page.exercises.map(({ rest }) => rest);

	test('is the one that every set but the warm-ups has', async () => {
		const page = await pushOf({ restSeconds: 90 }, { restSeconds: [60, 60, 60] });
		expect(restsShown(page)).toEqual(['1:30', '1:00']);

		page.showPanel({ kind: 'set', setId: currentRow(page).id });
		page.chooseType('toFailure');
		expect(restsShown(page)).toEqual(['1:30', '1:00']);
	});

	test('is left out when the sets’ rests differ', async () => {
		const page = await pushOf({ restSeconds: [60, 90, 90] });
		expect(restsShown(page)).toEqual([null]);
	});

	test('is left out when no rest follows any set', async () => {
		const page = await pushOf({ restSeconds: 0 });
		expect(restsShown(page)).toEqual([null]);
	});

	test('is left out for a superset’s exercise that has one after only some sets', async () => {
		// The bench press has one round more than the press, so only its last set ends a round.
		const page = await pushOf(
			{ sets: 3, restSeconds: 90, superset: 'a' },
			{ sets: 2, restSeconds: 60, superset: 'a' }
		);
		expect(restsShown(page)).toEqual([null, '1:00']);
	});
});

test('says while a panel with a coral button of its own is open', async () => {
	const page = await openPage();
	giveStartingWeights(page);

	page.showPanel({ kind: 'options' });
	expect(page.isPanelWithMainButtonOpen).toBe(false);
	page.finish();
	expect(page.isPanelWithMainButtonOpen).toBe(true);
	page.closePanel();
	expect(page.isPanelWithMainButtonOpen).toBe(false);
});
