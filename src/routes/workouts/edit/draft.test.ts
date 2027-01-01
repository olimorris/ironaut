import { describe, expect, test } from 'vitest';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
import { fiveByFiveSetup, supersetSetup } from '#lib/setup/fixtures.ts';
import { groupWithNext, moveOnePlace, takeOutOfSuperset } from '#lib/setup/edit/index.ts';
import { validateSetup } from '#lib/setup/index.ts';
import type { Setup } from '#lib/setup/index.ts';
import { exerciseIds } from '#lib/exercises/index.ts';
import {
	buildSetup,
	changeSetRest,
	findDraftProblems,
	newDraftExercise,
	openDraft,
	readSetRests,
	setRestsEachSet
} from './draft.ts';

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

describe('notes, rest times and supersets', () => {
	const firstPush = (setup: Setup) => setup.programme.days.push.exercises[0];
	const build = (setup: Setup, draft: ReturnType<typeof openDraft>) => {
		const built = buildSetup(setup, 'push', draft, noKeys);
		expect(validateSetup(built, exerciseIds)).toMatchObject({ ok: true });
		return built;
	};

	test.each(['', '   '])('a note cleared to "%s" is removed', (cleared) => {
		const draft = openDraft(defaultSetup, 'push');
		draft.exercises[0].note = 'Seat height 5';
		const noted = build(defaultSetup, draft);
		expect(firstPush(noted).note).toBe('Seat height 5');

		const again = openDraft(noted, 'push');
		again.exercises[0].note = cleared;

		expect(build(noted, again)).toEqual(defaultSetup);
	});

	test('one rest time, a time for each set, and none', () => {
		const draft = openDraft(defaultSetup, 'push');
		const [first] = draft.exercises;
		first.sets = 3;
		first.rest = '90';
		expect(firstPush(build(defaultSetup, draft)).restSeconds).toBe(90);

		setRestsEachSet(first, true);
		changeSetRest(first, 2, '120');
		expect(firstPush(build(defaultSetup, draft)).restSeconds).toEqual([90, 90, 120]);

		for (const set of [0, 1, 2]) changeSetRest(first, set, '');
		expect(Object.keys(firstPush(build(defaultSetup, draft)))).not.toContain('restSeconds');
	});

	test('changing the number of sets keeps the times, even while it is blank', () => {
		const draft = openDraft(defaultSetup, 'push');
		const [first] = draft.exercises;
		first.sets = 3;
		setRestsEachSet(first, true);
		['60', '90', '120'].forEach((typed, set) => changeSetRest(first, set, typed));

		first.sets = null;
		expect(readSetRests(first)).toEqual(['60', '90', '120']);
		first.sets = 1;
		first.sets = 12;
		expect(readSetRests(first).slice(0, 4)).toEqual(['60', '90', '120', '120']);
		first.sets = 2;
		expect(firstPush(build(defaultSetup, draft)).restSeconds).toEqual([60, 90]);
		first.sets = 4;
		expect(firstPush(build(defaultSetup, draft)).restSeconds).toEqual([60, 90, 120, 120]);
	});

	test('switching between one time and one for each set and back keeps the times', () => {
		const draft = openDraft(defaultSetup, 'push');
		const [first] = draft.exercises;
		first.sets = 2;
		setRestsEachSet(first, true);
		changeSetRest(first, 0, '60');
		changeSetRest(first, 1, '90');

		setRestsEachSet(first, false);
		expect(first.rest).toBe('60');
		setRestsEachSet(first, true);

		expect(readSetRests(first)).toEqual(['60', '90']);
	});

	test.each(['1:30', '-5', '1.5', 'soon', '99999999999999999999'])(
		'a rest time of "%s" stops the save',
		(typed) => {
			const draft = openDraft(defaultSetup, 'push');
			draft.exercises[0].rest = typed;

			expect(findDraftProblems(draft, () => 'Bench')).toEqual([
				'Bench: rest times must be whole numbers of seconds, 0 or more.'
			]);
		}
	);

	test('a time for some sets and not others stops the save', () => {
		const draft = openDraft(defaultSetup, 'push');
		const [first] = draft.exercises;
		first.sets = 2;
		setRestsEachSet(first, true);
		changeSetRest(first, 1, '60');
		changeSetRest(first, 0, '');

		expect(findDraftProblems(draft, () => 'Bench')).toEqual([
			'Bench: give a rest time for every set, or leave them all empty.'
		]);
	});

	test('grouping, moving and taking out are saved', () => {
		const draft = openDraft(defaultSetup, 'push');
		const [first, second, third] = draft.exercises.map(({ exerciseId }) => exerciseId);
		groupWithNext(draft.exercises, 0);
		groupWithNext(draft.exercises, 1);
		moveOnePlace(draft.exercises, 2, -1);
		takeOutOfSuperset(draft.exercises, 1);

		const { exercises } = build(defaultSetup, draft).programme.days.push;

		expect(exercises.slice(0, 3).map(({ exercise }) => exercise)).toEqual([first, second, third]);
		expect(exercises[0].superset).toBe(exercises[1].superset);
		expect(exercises[0].superset).toBeDefined();
		expect(exercises[2].superset).toBeUndefined();
	});

	test('an unrelated edit leaves every note, rest time and superset as it was', () => {
		const setup = supersetSetup();
		setup.programme.days.b.exercises[0].note = '  Brace {first}\n ';
		setup.programme.days.a.exercises[0].note = '   ';
		const draft = openDraft(setup, 'a');
		draft.name = 'Renamed';
		draft.exercises[0].minReps = 3;
		draft.exercises.push(newDraftExercise(setup, 'barbell-row', 99));

		const { days } = buildSetup(setup, 'a', draft, noKeys).programme;

		const [squat, bench, added] = days.a.exercises;
		const [openedSquat, openedBench] = setup.programme.days.a.exercises;
		expect(squat).toEqual({ ...openedSquat, repRange: [3, openedSquat.repRange[1]] });
		expect(bench).toEqual(openedBench);
		expect(Object.keys(added).sort()).toEqual(['exercise', 'progression', 'repRange', 'sets']);
		expect(days.b).toEqual(setup.programme.days.b);
	});
});
