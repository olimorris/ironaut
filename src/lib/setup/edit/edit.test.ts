import { describe, expect, test } from 'vitest';
import { defaultSetup } from '../built-in/default';
import { heavyDutyExampleSetup } from '../built-in/heavy-duty';
import { exerciseIds, fiveByFiveSetup, heavyDutySetup } from '../fixtures';
import type { Setup } from '../schema';
import { validateSetup } from '../validate';
import {
	addExercise,
	addWorkout,
	changeExercise,
	moveExercise,
	moveInRotation,
	removeExercise,
	removeWorkout,
	renameWorkout
} from './index';

const noHistory: ReadonlySet<string> = new Set();

/** Runs an edit, checks that it left its input alone, and returns the result. */
function edit<Result>(setup: Setup, change: (setup: Setup) => Result): Result {
	const before = structuredClone(setup);
	const result = change(setup);
	expect(setup).toEqual(before);
	return result;
}

/** The setup that `change` should give, written as changes to a copy. */
function expected(setup: Setup, change: (copy: Setup) => void): Setup {
	const copy = structuredClone(setup);
	change(copy);
	return copy;
}

const withRotation = (...rotation: string[]): Setup =>
	expected(fiveByFiveSetup(), ({ programme }) => {
		programme.rotation = rotation;
	});

describe('workouts', () => {
	test('adding puts an empty workout last in the rotation', () => {
		const setup = fiveByFiveSetup();

		const added = edit(setup, (opened) => addWorkout(opened, 'Arm Day', opened, noHistory));

		expect(added.workoutKey).toBe('arm-day');
		expect(added.setup).toEqual(
			expected(setup, ({ programme }) => {
				programme.days['arm-day'] = { name: 'Arm Day', exercises: [] };
				programme.rotation = ['a', 'b', 'arm-day'];
			})
		);
	});

	test.each([
		['a key in the setup', 'A', [], 'a-2'],
		['a removed workout in history', 'Push', ['push'], 'push-2'],
		['several taken keys', 'Push', ['push', 'push-2'], 'push-3'],
		['accents', 'Épaules', [], 'epaules'],
		['no Latin letters', '胸の日', [], 'workout'],
		['no Latin letters, twice', '💪', ['workout'], 'workout-2'],
		['only digits', '2', [], 'workout-2'],
		['a name every object has', 'Constructor', [], 'constructor']
	])('a new key copes with %s', (_, name, history, key) => {
		const setup = fiveByFiveSetup();

		const added = addWorkout(setup, name, setup, new Set(history));

		expect(added.workoutKey).toBe(key);
		expect(added.setup.programme.days[key].name).toBe(name);
	});

	test('a new workout never takes the key of one removed in the same edit', () => {
		const opened = structuredClone(defaultSetup);
		const removed = removeWorkout(opened, 'push');
		if (!('setup' in removed)) throw new Error(removed.problem);

		const added = addWorkout(removed.setup, 'Push', opened, noHistory);

		expect(added.workoutKey).toBe('push-2');
		expect(added.setup.programme.days).not.toHaveProperty('push');
	});

	test('renaming changes only the name', () => {
		const setup = fiveByFiveSetup();

		const renamed = edit(setup, (opened) => renameWorkout(opened, 'a', 'Squat day'));

		expect(renamed).toEqual(
			expected(setup, ({ programme }) => {
				programme.days.a.name = 'Squat day';
			})
		);
	});

	test('moving a place keeps a repeated workout’s other places', () => {
		const setup = withRotation('a', 'b', 'a', 'b');

		const moved = edit(setup, (opened) => moveInRotation(opened, 2, 0));

		expect(moved).toEqual(withRotation('a', 'a', 'b', 'b'));
	});

	test('removing takes out the workout and every place it had', () => {
		const setup = withRotation('a', 'b', 'a');

		const removed = edit(setup, (opened) => removeWorkout(opened, 'a'));

		expect(removed).toEqual({
			setup: expected(setup, ({ programme }) => {
				delete programme.days.a;
				programme.rotation = ['b'];
			})
		});
	});

	test('removing is refused if the rotation would be empty', () => {
		const setup = withRotation('a', 'a');

		const removed = edit(setup, (opened) => removeWorkout(opened, 'a'));

		expect(removed).toEqual({
			problem: 'Workout A is the only workout in your rotation. Add another before removing it.'
		});
	});
});

describe('exercises', () => {
	test.each([
		['the default setup', defaultSetup, { sets: 3, repRange: [8, 12], progression: 'double' }],
		[
			'the Heavy Duty setup',
			heavyDutyExampleSetup,
			{ sets: 1, repRange: [8, 12], toFailure: true, progression: 'double' }
		]
	])('adding to %s uses its usual settings, and no warm-up', (_, setup, settings) => {
		const added = edit(setup, (opened) => addExercise(opened, 'push', 'deadlift', opened));

		expect(added).toEqual(
			expected(setup, ({ programme }) => {
				programme.days.push.exercises.push({
					exercise: 'deadlift',
					...(settings as { sets: number; repRange: [number, number]; progression: string })
				});
			})
		);
	});

	test('adding takes the first of a tie', () => {
		const setup = expected(fiveByFiveSetup(), ({ programme }) => {
			programme.days.a.exercises[1].sets = 3;
			programme.days.b.exercises[0].sets = 3;
			programme.days.b.exercises[1].sets = 5;
		});

		const added = addExercise(setup, 'a', 'deadlift', setup);

		expect(added.programme.days.a.exercises.at(-1)!.sets).toBe(5);
	});

	test('a new workout can be filled, even after every exercise is removed', () => {
		const opened = heavyDutySetup();
		const emptied = removeExercise(opened, 'push', 0);
		const { setup, workoutKey } = addWorkout(emptied, 'Pull', opened, noHistory);

		const refilled = addExercise(
			addExercise(setup, workoutKey, 'deadlift', opened),
			'push',
			'barbell-row',
			opened
		);

		expect(refilled.programme.days.pull.exercises).toEqual([
			{ exercise: 'deadlift', sets: 1, repRange: [6, 8], toFailure: true, progression: 'double' }
		]);
		expect(validateSetup(refilled, exerciseIds).ok).toBe(true);
	});

	test('moving reorders one workout', () => {
		const setup = fiveByFiveSetup();

		const moved = edit(setup, (opened) => moveExercise(opened, 'a', 1, 0));

		expect(moved).toEqual(
			expected(setup, ({ programme }) => {
				programme.days.a.exercises.reverse();
			})
		);
	});

	/** Heavy Duty with its one exercise in the workout twice. */
	const doubled = () =>
		expected(heavyDutySetup(), ({ programme }) => {
			programme.days.push.exercises.push(structuredClone(programme.days.push.exercises[0]));
		});

	test('removing takes out only the chosen entry', () => {
		const setup = expected(doubled(), ({ programme }) => {
			programme.days.push.exercises[1].sets = 2;
		});

		const removed = edit(setup, (opened) => removeExercise(opened, 'push', 1));

		expect(removed).toEqual(heavyDutySetup());
	});

	test('changing affects only the chosen entry, and keeps its warm-up and progression', () => {
		const setup = doubled();
		const changes = { sets: 4, repRange: [10, 12] as [number, number], toFailure: false };

		const changed = edit(setup, (opened) => changeExercise(opened, 'push', 1, changes));

		expect(changed).toEqual(
			expected(setup, ({ programme }) => {
				Object.assign(programme.days.push.exercises[1], changes);
			})
		);
	});

	test.each([
		['an unknown workout', () => removeExercise(fiveByFiveSetup(), 'toString', 0)],
		['a missing exercise', () => changeExercise(fiveByFiveSetup(), 'a', 2, { sets: 1 })],
		['a missing place in the rotation', () => moveInRotation(fiveByFiveSetup(), 0, -1)]
	])('%s throws', (_, change) => {
		expect(change).toThrow();
	});
});
