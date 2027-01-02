import { describe, expect, test } from 'vitest';
import type { Equipment } from '#lib/equipment/index.ts';
import { findExercise } from '#lib/exercises/index.ts';
import type { SessionWithSets } from '#lib/history/index.ts';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
import type { WorkoutStorage } from './storage.ts';
import { describeRestTime, findSupersetPlace, labelSuperset, previewWorkout } from './workouts.ts';

test.each([
	[90, 'Rest 1:30'],
	[0, 'No rest'],
	[[60, 0, 125], 'Rest by set: 1:00, 0:00, 2:05']
])('a rest of %j reads as "%s"', (restSeconds, words) => {
	expect(describeRestTime(restSeconds)).toBe(words);
});

describe('findSupersetPlace', () => {
	const exercises = [
		{ superset: 'a' },
		{ superset: 'a' },
		{ superset: 'b' },
		{ superset: 'b' },
		{}
	];
	const nameOf = (index: number) => `Number ${index}`;

	test('keeps two neighbouring supersets apart', () => {
		expect(findSupersetPlace(exercises, 1, nameOf)).toEqual({
			partnerNames: ['Number 0'],
			isFirst: false,
			isLast: true
		});
		expect(findSupersetPlace(exercises, 2, nameOf)).toEqual({
			partnerNames: ['Number 3'],
			isFirst: true,
			isLast: false
		});
	});

	test('is null outside a superset', () => {
		expect(findSupersetPlace(exercises, 4, nameOf)).toBeNull();
	});
});

test('a superset is labelled with all the other exercises in it', () => {
	const place = { partnerNames: ['Dip', 'Row', 'Curl'], isFirst: true, isLast: false };

	expect(labelSuperset(place)).toBe('Superset with Dip, Row and Curl');
});

describe('the load of a target', () => {
	const EQUIPMENT: Equipment[] = [
		{ id: 'bar', name: 'Bar', type: 'barbell', weights: { listKg: [] }, barKg: 15 },
		{ id: 'bells', name: 'Dumbbells', type: 'dumbbell', weights: { listKg: [12, 14] } },
		{ id: 'machine', name: 'Machine', type: 'machine', weights: { listKg: [30, 35, 40] } },
		{ id: 'cable', name: 'Cable', type: 'cable', weights: { listKg: [5, 10, 15] } }
	];

	/** One set that fell short of the rep range, so the next target keeps its weight. */
	const didSet = (exercise: string, equipment: string, weightKg: number): SessionWithSets => ({
		id: 'session',
		date: '2026-12-28',
		startedAt: '2026-12-28T12:00:00.000Z',
		setupDay: 'push',
		sets: [
			{
				id: 'set',
				sessionId: 'session',
				exercise,
				equipment,
				position: 1,
				weightKg,
				fullReps: 3,
				partialReps: 0,
				restPauseReps: 0,
				isWarmup: false,
				reachedFailure: false,
				setupRevision: 1,
				completedAt: '2026-12-28T12:05:00.000Z'
			}
		]
	});

	/** The load of a workout's only exercise. */
	function loadOf(exerciseId: string, history: SessionWithSets[], platesKg = [20, 10, 5, 2.5]) {
		const setup = structuredClone(defaultSetup);
		setup.programme.days.push.exercises = [
			{ ...setup.programme.days.push.exercises[0], exercise: exerciseId }
		];
		const storage = { readSessions: () => [] } as unknown as WorkoutStorage;
		const data = {
			weightUnit: 'kg' as const,
			exercises: [{ ...findExercise(exerciseId)!, isCustom: false, isHidden: false }],
			equipment: EQUIPMENT,
			platesKg,
			history
		};
		return previewWorkout(storage, data, setup, 'push')[0].load;
	}

	test('has the plates for a barbell, from the person’s bar and plates', () => {
		const bench = 'barbell-bench-press';

		expect(loadOf(bench, [didSet(bench, 'bar', 65)])).toEqual({
			equipment: 'barbell',
			weightKg: 65,
			platesPerSide: { platesPerSideKg: [20, 5] }
		});
	});

	test('says when the plates cannot make the weight', () => {
		const bench = 'barbell-bench-press';

		expect(loadOf(bench, [didSet(bench, 'bar', 65)], [20])).toMatchObject({
			platesPerSide: { cannotBeMade: true }
		});
	});

	test.each([
		['dumbbell-bench-press', 'bells', 'dumbbell', 14, [12, 14]],
		['machine-chest-press', 'machine', 'machine', 35, [30, 35, 40]],
		['triceps-pushdown', 'cable', 'cable', 10, [5, 10, 15]]
	])(
		'of %s has the weights of its equipment',
		(exercise, piece, equipment, weightKg, weightsKg) => {
			expect(loadOf(exercise, [didSet(exercise, piece, weightKg)])).toEqual({
				equipment,
				weightKg,
				weightsKg
			});
		}
	);

	test('is bodyweight for a bodyweight exercise, with no equipment or history', () => {
		expect(loadOf('pull-up', [])).toEqual({ equipment: 'bodyweight', weightKg: 0 });
	});

	test('is null with no target weight', () => {
		expect(loadOf('barbell-bench-press', [])).toBeNull();
	});
});
