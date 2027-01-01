import { describe, expect, test } from 'vitest';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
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
