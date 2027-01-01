import { describe, expect, test } from 'vitest';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
import { fiveByFiveSetup, supersetSetup } from '#lib/setup/fixtures.ts';
import type { Setup } from '#lib/setup/index.ts';
import { buildSetup, findDraftProblems, newDraftExercise, openDraft } from './draft.ts';

const noKeys = new Set<string>();
const pushExercises = defaultSetup.programme.days.push.exercises;

describe('buildSetup', () => {
	test('an untouched draft leaves the setup as it was', () => {
		const draft = openDraft(defaultSetup, 'push');

		expect(buildSetup(defaultSetup, 'push', draft, noKeys)).toEqual(defaultSetup);
	});

	test('keeps warm-ups and progression through removing, reordering, adding and changing', () => {
		const draft = openDraft(defaultSetup, 'push');
		const [first, second, ...rest] = draft.exercises;
		const added = newDraftExercise(defaultSetup, 'barbell-squat', 99);
		draft.exercises = [added, ...rest.slice(1), { ...first, sets: 7 }];
		draft.name = ' Chest day ';

		const { days } = buildSetup(defaultSetup, 'push', draft, noKeys).programme;

		expect(days.push.name).toBe('Chest day');
		expect(days.push.exercises[0]).toMatchObject({ exercise: 'barbell-squat' });
		expect(days.push.exercises[0].warmup).toBeUndefined();
		expect(days.push.exercises.slice(1)).toEqual([
			...pushExercises.slice(3),
			{ ...pushExercises[0], sets: 7 }
		]);
		expect(days.push.exercises.map(({ exercise }) => exercise)).not.toContain(second.exerciseId);
		expect(days.pull).toEqual(defaultSetup.programme.days.pull);
	});

	describe('with a superset', () => {
		/** A workout of deadlifts, then a superset of squats and bench presses. */
		function setupWithSuperset(): Setup {
			const setup = supersetSetup();
			const [deadlift] = fiveByFiveSetup().programme.days.b.exercises.slice(-1);
			setup.programme.days.a.exercises.unshift(deadlift);
			return setup;
		}

		test('only the final order decides whether it survives', () => {
			const setup = setupWithSuperset();
			const [deadlift, squat, bench] = setup.programme.days.a.exercises;
			const draft = openDraft(setup, 'a');
			const [x, first, second] = draft.exercises;
			draft.exercises = [first, second, x];

			const { days } = buildSetup(setup, 'a', draft, noKeys).programme;

			expect(days.a.exercises).toEqual([squat, bench, deadlift]);
		});

		test('removing one of a pair drops the other’s label, and nothing else', () => {
			const setup = setupWithSuperset();
			const [deadlift, , { superset, ...bench }] = setup.programme.days.a.exercises;
			const draft = openDraft(setup, 'a');
			draft.exercises.splice(1, 1);

			const { days } = buildSetup(setup, 'a', draft, noKeys).programme;

			expect(superset).toBe('a');
			expect(days.a.exercises).toEqual([deadlift, bench]);
		});

		test('an exercise added in the middle splits it', () => {
			const setup = setupWithSuperset();
			const draft = openDraft(setup, 'a');
			draft.exercises.splice(2, 0, newDraftExercise(setup, 'barbell-row', 99));

			const { days } = buildSetup(setup, 'a', draft, noKeys).programme;

			expect(days.a.exercises.map(({ exercise }) => exercise)).toEqual([
				'deadlift',
				'barbell-squat',
				'barbell-row',
				'barbell-bench-press'
			]);
			expect(days.a.exercises.map(({ superset }) => superset)).toEqual(Array(4).fill(undefined));
		});

		test('notes and rests follow their exercise, and rests match its new sets', () => {
			const setup = setupWithSuperset();
			const draft = openDraft(setup, 'a');
			const [x, first, second] = draft.exercises;
			draft.exercises = [{ ...second, sets: 2 }, { ...first, minReps: 3 }, x];

			const { days } = buildSetup(setup, 'a', draft, noKeys).programme;

			expect(days.a.exercises[0]).toMatchObject({ restSeconds: [60, 60], superset: 'a' });
			expect(days.a.exercises[1]).toMatchObject({
				note: 'Rack height {5}',
				restSeconds: 0,
				superset: 'a'
			});
		});
	});

	test('a new workout is keyed by its name and comes last, avoiding keys in history', () => {
		const draft = openDraft(defaultSetup, null);
		draft.name = 'Arms';
		draft.exercises = [newDraftExercise(defaultSetup, 'barbell-curl', 0)];

		const { programme } = buildSetup(defaultSetup, null, draft, new Set(['arms']));

		expect(programme.rotation).toEqual([...defaultSetup.programme.rotation, 'arms-2']);
		expect(programme.days['arms-2']).toMatchObject({ name: 'Arms' });
	});
});

test('findDraftProblems says everything that has to be fixed', () => {
	const draft = openDraft(defaultSetup, 'push');
	draft.name = '  ';
	draft.exercises = [
		{ ...draft.exercises[0], sets: 2.5, minReps: null },
		{ ...draft.exercises[1], sets: null, minReps: 9, maxReps: 8 }
	];

	expect(findDraftProblems(draft, () => 'Bench')).toEqual([
		'Give the workout a name.',
		'Bench: sets must be a whole number of 1 or more.',
		'Bench: reps must be whole numbers of 1 or more.',
		'Bench: sets must be a whole number of 1 or more.',
		"Bench: the fewest reps can't be more than the most reps."
	]);
	expect(findDraftProblems(openDraft(defaultSetup, null), () => '')).toEqual([
		'Give the workout a name.',
		'Add at least one exercise.'
	]);
});
