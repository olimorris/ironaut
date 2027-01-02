import { describe, expect, test } from 'vitest';
import type { SessionWithSets, WorkoutSet } from '#lib/history/index.ts';
import { defaultSetup } from '#lib/setup/index.ts';
import type { WorkoutData } from './active-workout.svelte.ts';
import {
	compareWithLast,
	describeDuration,
	describeResult,
	findBestSet,
	summarizeWorkout,
	type DoneInWorkout
} from './finish-summary.ts';

const result = (weightKg: number, fullReps: number) => ({ weightKg, fullReps });

describe('the best set', () => {
	test('is the heaviest, whatever its reps', () => {
		const sets = [result(60, 12), result(62.5, 3), result(40, 20)];
		expect(findBestSet(sets, 'kg')).toBe(sets[1]);
	});

	test('is the one with the most full reps at the same weight', () => {
		const sets = [result(60, 7), result(60, 9), result(60, 8)];
		expect(findBestSet(sets, 'kg')).toBe(sets[1]);
	});

	test('is undefined with no sets', () => {
		expect(findBestSet([], 'kg')).toBeUndefined();
	});
});

describe('comparing with last time', () => {
	test.each([
		['a heavier weight for fewer reps', result(62.5, 3), 'Beat last time'],
		['more reps at the same weight', result(60, 9), 'Beat last time'],
		['the same weight and reps', result(60, 8), 'Same as last time'],
		['fewer reps at the same weight', result(60, 7), 'Below last time'],
		['a lighter weight for more reps', result(57.5, 12), 'Below last time']
	])('%s', (_, today, expected) => {
		expect(compareWithLast(today, result(60, 8), 'kg')).toBe(expected);
	});

	test('says when there is nothing to compare with', () => {
		expect(compareWithLast(result(60, 8), undefined, 'kg')).toBe('No earlier result');
	});

	test('counts weights that look the same as the same', () => {
		// 100 lb, and the same weight rounded, as another app might have stored it.
		expect(compareWithLast(result(45.359237, 5), result(45.36, 5), 'lb')).toBe('Same as last time');
	});
});

describe('the time a workout took', () => {
	const startedAt = '2026-12-31T10:00:00.000Z';
	const after = (seconds: number) => ({
		completedAt: new Date(Date.parse(startedAt) + seconds * 1000).toISOString()
	});

	test.each([
		[0, 'Less than a minute'],
		[59, 'Less than a minute'],
		[60, '1 minute'],
		[41 * 60 + 59, '41 minutes'],
		[59 * 60, '59 minutes'],
		[60 * 60, '1 hour'],
		[61 * 60, '1 hour 1 minute'],
		[125 * 60, '2 hours 5 minutes'],
		[-60, 'Less than a minute']
	])('%i seconds is "%s"', (seconds, expected) => {
		expect(describeDuration(startedAt, [after(seconds)])).toBe(expected);
	});

	test('runs to the latest set, whatever order they are listed in', () => {
		expect(describeDuration(startedAt, [after(600), after(120)])).toBe('10 minutes');
	});
});

test.each([
	[100, 5, 'kg', '100 × 5'],
	[45.359237, 5, 'lb', '100 × 5'],
	[0, 7, 'kg', '7 reps'],
	[0, 1, 'kg', '1 rep']
] as const)('%s kg for %i is written in %s as "%s"', (weightKg, reps, unit, expected) => {
	expect(describeResult(weightKg, reps, unit)).toBe(expected);
});

describe('the summary', () => {
	const BENCH = 'barbell-bench-press';
	const PRESS = 'dumbbell-shoulder-press';
	const session = {
		id: 'today',
		date: '2026-12-31',
		startedAt: '2026-12-31T10:00:00.000Z',
		setupDay: 'push'
	};
	const data: WorkoutData = {
		weightUnit: 'kg',
		exercises: [
			{
				id: BENCH,
				name: 'Bench',
				equipment: 'barbell',
				mainMuscles: [],
				secondaryMuscles: [],
				isCustom: false,
				isHidden: false
			},
			{
				id: PRESS,
				name: 'Press',
				equipment: 'dumbbell',
				mainMuscles: [],
				secondaryMuscles: [],
				isCustom: false,
				isHidden: false
			}
		],
		equipment: [
			{ id: 'bar', type: 'barbell', name: 'Barbell', weights: { listKg: [20, 60, 62.5] } },
			{ id: 'smith', type: 'machine', name: 'Smith machine', weights: { listKg: [20, 40] } }
		],
		platesKg: [],
		history: []
	};
	const [programmed, programmedPress] = defaultSetup.programme.days.push.exercises;

	let setCount = 0;
	const set = (change: Partial<WorkoutSet> = {}): WorkoutSet => ({
		id: `set ${++setCount}`,
		sessionId: session.id,
		exercise: BENCH,
		equipment: 'bar',
		position: 1,
		weightKg: 60,
		fullReps: 8,
		partialReps: 0,
		restPauseReps: 0,
		isWarmup: false,
		reachedFailure: false,
		setupRevision: 1,
		completedAt: '2026-12-31T10:41:00.000Z',
		...change
	});
	const earlier = (date: string, ...sets: WorkoutSet[]): SessionWithSets => ({
		...session,
		id: date,
		date,
		startedAt: `${date}T10:00:00.000Z`,
		sets
	});

	const summarize = (done: DoneInWorkout[], history: SessionWithSets[] = []) =>
		summarizeWorkout({ session, setup: defaultSetup, dayName: 'Push' }, done, history, data);
	const bench = (...sets: WorkoutSet[]) => ({ position: 1, programmed, sets });
	const press = (...sets: WorkoutSet[]) => ({ position: 2, programmed: programmedPress, sets });

	test('is null with only warm-ups done', () => {
		expect(summarize([bench(set({ isWarmup: true })), press()])).toBeNull();
	});

	test('compares with the last earlier workout on that equipment, leaving out warm-ups', () => {
		const history = [
			earlier('2026-12-20', set({ weightKg: 62.5 })),
			earlier('2026-12-24', set({ fullReps: 7 }), set({ weightKg: 100, isWarmup: true })),
			earlier('2026-12-28', set({ equipment: 'smith', weightKg: 80 })),
			// A later one, such as from another device.
			{ ...earlier('2027-01-02', set({ weightKg: 70 })), startedAt: '2027-01-02T10:00:00.000Z' }
		];

		const summary = summarize(
			[bench(set({ weightKg: 100, isWarmup: true }), set()), press(set({ exercise: PRESS }))],
			history
		)!;

		expect(summary.title).toBe('Push done');
		expect(summary.subtitle).toBe('41 minutes. You beat last time on 1 of 2 exercises.');
		expect(summary.rows).toMatchObject([
			{ name: 'Bench', equipmentName: null, today: '60 × 8', comparison: 'Beat last time' },
			{ name: 'Press', today: '60 × 8', comparison: 'No earlier result' }
		]);
	});

	test('says nothing of beating last time if nothing did', () => {
		expect(summarize([bench(set())])!.subtitle).toBe('41 minutes.');
	});

	// Sets of 10 reach the top of the bench press's 6 to 10, but not of 8 to 12.
	const swappedInForBench = (exercise: string) =>
		bench(...[1, 2, 3].map(() => set({ exercise, weightKg: 60, fullReps: 10 })));

	test.each([
		['its own place that day, though that was not done', PRESS],
		['its place on another day', 'lat-pulldown']
	])('a swapped-in exercise gets its next target from %s', (_, exercise) => {
		expect(summarize([swappedInForBench(exercise)])!.rows[0].next).toBe('60 × 11');
	});

	test('a swapped-in exercise that is not in the setup gets its next target from the replaced one', () => {
		expect(summarize([swappedInForBench('machine-chest-press')])!.rows[0].next).toBe('62.5 × 6');
	});

	test('has a row for each equipment an exercise was done on, with to-failure sets', () => {
		const summary = summarize([
			bench(set(), set({ equipment: 'smith', weightKg: 40, reachedFailure: true }))
		])!;

		expect(summary.rows).toMatchObject([
			{ name: 'Bench', equipmentName: 'Barbell', today: '60 × 8' },
			{ name: 'Bench', equipmentName: 'Smith machine', today: '40 × 8' }
		]);
	});
});
