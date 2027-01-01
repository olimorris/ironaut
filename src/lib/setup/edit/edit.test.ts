import { describe, expect, test } from 'vitest';
import { defaultSetup } from '../built-in/default';
import { heavyDutyExampleSetup } from '../built-in/heavy-duty';
import { exerciseIds, fiveByFiveSetup, heavyDutySetup, supersetSetup } from '../fixtures';
import type { Setup } from '../schema';
import { validateSetup } from '../validate';
import {
	addExercise,
	addWorkout,
	arrangeExercises,
	canMoveOnePlace,
	changeExercise,
	groupWithNext,
	moveOnePlace,
	moveExercise,
	moveInRotation,
	removeExercise,
	removeWorkout,
	renameWorkout,
	setSupersets,
	setWorkoutStyle,
	takeOutOfSuperset,
	type Step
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

/**
 * 5x5 whose first workout has an exercise for each of these superset labels, where `-` has none.
 * Each has its own note, to tell them apart.
 */
function withLabels(labels: string): Setup {
	return expected(fiveByFiveSetup(), ({ programme }) => {
		const [exercise] = programme.days.a.exercises;
		programme.days.a.exercises = labels.split(' ').map((label, index) => ({
			...exercise,
			note: `Number ${index}`,
			...(label === '-' ? {} : { superset: label })
		}));
	});
}

const labelsIn = ({ programme }: Setup) =>
	programme.days.a.exercises.map(({ superset }) => superset ?? '-').join(' ');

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

	test('arranging removes what is left out, and orders the rest', () => {
		const setup = withLabels('- - -');

		const arranged = edit(setup, (opened) => arrangeExercises(opened, 'a', [2, 0]));

		const [first, , third] = setup.programme.days.a.exercises;
		expect(arranged.programme.days.a.exercises).toEqual([third, first]);
	});

	test('an added exercise gets no note, rest or superset', () => {
		const setup = supersetSetup();

		const added = addExercise(setup, 'a', 'deadlift', setup);

		expect(Object.keys(added.programme.days.a.exercises.at(-1)!).sort()).toEqual([
			'exercise',
			'progression',
			'repRange',
			'sets'
		]);
	});

	test.each<[string, number | number[], Parameters<typeof changeExercise>[3], number | number[]]>([
		['fewer sets drop rests from the end', [10, 20, 30], { sets: 2 }, [10, 20]],
		['more sets repeat the last rest', [10, 20, 30], { sets: 5 }, [10, 20, 30, 30, 30]],
		['one rest for every set stays', 90, { sets: 5 }, 90],
		['other changes keep the rests', [10, 20, 30], { toFailure: true }, [10, 20, 30]]
	])('%s', (_, restSeconds, changes, expectedRests) => {
		const setup = expected(fiveByFiveSetup(), ({ programme }) => {
			Object.assign(programme.days.a.exercises[0], { sets: 3, restSeconds, note: 'Brace' });
		});

		const changed = edit(setup, (opened) => changeExercise(opened, 'a', 0, changes));

		expect(changed).toEqual(
			expected(setup, ({ programme }) => {
				Object.assign(programme.days.a.exercises[0], changes, { restSeconds: expectedRests });
			})
		);
	});

	test.each([
		['an unknown workout', () => removeExercise(fiveByFiveSetup(), 'toString', 0)],
		['arranging a missing exercise', () => arrangeExercises(fiveByFiveSetup(), 'a', [0, 2])],
		['a missing exercise', () => changeExercise(fiveByFiveSetup(), 'a', 2, { sets: 1 })],
		['a missing place in the rotation', () => moveInRotation(fiveByFiveSetup(), 0, -1)]
	])('%s throws', (_, change) => {
		expect(change).toThrow();
	});
});

describe('supersets after an edit', () => {
	const remove = (index: number) => (setup: Setup) => removeExercise(setup, 'a', index);
	const move = (from: number, to: number) => (setup: Setup) => moveExercise(setup, 'a', from, to);
	const arrange =
		(...indexes: number[]) =>
		(setup: Setup) =>
			arrangeExercises(setup, 'a', indexes);

	test.each<[string, string, (setup: Setup) => Setup, string]>([
		['removing one of a pair drops the other', 'a a -', remove(0), '- -'],
		['removing one of three keeps the pair', 'a a a', remove(1), 'a a'],
		['removing what is between two supersets keeps both', 'a a - b b', remove(2), 'a a b b'],
		['moving an exercise between a pair drops both', '- a a', move(0, 1), '- - -'],
		['an exercise moved into three leaves the pair', 'a a a -', move(3, 1), '- - a a'],
		['the longest run keeps the label', 'a a a a a -', move(5, 2), '- - - a a a'],
		['the first of two equal runs keeps it', 'a a a a -', move(4, 2), 'a a - - -'],
		['another superset is left alone', 'a a b b', move(0, 3), '- b b -'],
		['moving within a superset keeps it', 'a a a', move(0, 2), 'a a a'],
		['only the final order counts', '- a a', arrange(1, 2, 0), 'a a -'],
		['arranging can remove one of a pair', '- a a', arrange(2, 0), '- -']
	])('%s', (_, labels, change, expectedLabels) => {
		const setup = withLabels(labels);

		const edited = edit(setup, change);

		expect(labelsIn(edited)).toBe(expectedLabels);
		expect(validateSetup(edited, exerciseIds).ok).toBe(true);
		for (const exercise of edited.programme.days.a.exercises) {
			const original = setup.programme.days.a.exercises.find(({ note }) => note === exercise.note)!;
			expect({ ...exercise, superset: null }).toEqual({ ...original, superset: null });
		}
	});
});

/** Exercises named by their place at the start, with these superset labels, where `-` has none. */
function listOf(labels: string) {
	return labels
		.split(' ')
		.map((label, id) => ({ id, ...(label === '-' ? {} : { superset: label }) }));
}

/** Such as "0:a 1:a 2". */
const show = (list: { id: number; superset?: string }[]) =>
	list.map(({ id, superset }) => (superset ? `${id}:${superset}` : `${id}`)).join(' ');

describe('grouping and moving a list of exercises', () => {
	test.each([
		['two with none', '- - -', 0, '0:1 1:1 2'],
		['one before a superset', '- a a', 0, '0:a 1:a 2:a'],
		['one after a superset', 'a a -', 1, '0:a 1:a 2:a'],
		['two supersets', 'a a b b', 1, '0:a 1:a 2:a 3:a'],
		['beside another superset', '1 1 - -', 2, '0:1 1:1 2:2 3:2']
	])('grouping %s with the next', (_, labels, index, result) => {
		const list = listOf(labels);

		groupWithNext(list, index);

		expect(show(list)).toBe(result);
	});

	test.each([
		['the first stays where it is', 'a a a', 0, '0 1:a 2:a'],
		['the last stays where it is', 'a a a', 2, '0:a 1:a 2'],
		['one from the middle moves after the rest', 'a a a a -', 1, '0:a 2:a 3:a 1 4'],
		['one of a pair leaves no superset', 'a a', 0, '0 1']
	])('taking out of a superset: %s', (_, labels, index, result) => {
		const list = listOf(labels);

		takeOutOfSuperset(list, index);

		expect(show(list)).toBe(result);
	});

	test.each<[string, string, number, Step, string]>([
		['within a superset only reorders', 'a a a', 1, -1, '1:a 0:a 2:a'],
		['the first up takes it out', '- a a a', 1, -1, '0 1 2:a 3:a'],
		['the last down takes it out', 'a a a -', 2, 1, '0:a 1:a 2 3'],
		['out at the top of the list', 'a a a', 0, -1, '0 1:a 2:a'],
		['out at the foot of the list', 'a a a', 2, 1, '0:a 1:a 2'],
		['out of a pair ends it', 'a a', 1, 1, '0 1'],
		['up past a superset', 'a a a -', 3, -1, '3 0:a 1:a 2:a'],
		['down past a superset', '- a a -', 0, 1, '1:a 2:a 0 3'],
		['out beside a superset does not join it', 'a a b b b', 2, -1, '0:a 1:a 2 3:b 4:b'],
		['past one of two neighbouring supersets', 'a a - b b', 2, 1, '0:a 1:a 3:b 4:b 2'],
		['past a plain exercise', '- - a a', 0, 1, '1 0 2:a 3:a']
	])('moving %s', (_, labels, index, step, result) => {
		const list = listOf(labels);

		expect(canMoveOnePlace(list, index, step)).toBe(true);
		moveOnePlace(list, index, step);

		expect(show(list)).toBe(result);
	});

	test('a plain exercise cannot move past an end', () => {
		const list = listOf('- a a -');

		expect(canMoveOnePlace(list, 0, -1)).toBe(false);
		expect(canMoveOnePlace(list, 3, 1)).toBe(false);
	});
});

describe('notes, rests and superset labels', () => {
	test('a note and rest time given as undefined are removed', () => {
		const setup = supersetSetup();

		const changed = edit(setup, (opened) =>
			changeExercise(opened, 'a', 0, { note: undefined, restSeconds: undefined })
		);

		const [squat] = changed.programme.days.a.exercises;
		expect(Object.keys(squat)).not.toContain('note');
		expect(Object.keys(squat)).not.toContain('restSeconds');
		expect(squat.superset).toBe('a');
	});

	test('setting labels changes them all at once, and leaves no superset of one', () => {
		const setup = withLabels('a a - - -');

		const changed = edit(setup, (opened) =>
			setSupersets(opened, 'a', [undefined, 'a', 'b', 'b', undefined])
		);

		expect(labelsIn(changed)).toBe('- - b b -');
		expect(changed.programme.days.a.exercises[0].note).toBe('Number 0');
	});
});

describe('setWorkoutStyle', () => {
	test('changes only which screen workouts are done on', () => {
		const changed = setWorkoutStyle(defaultSetup, 'one-page');

		expect(changed.screens.workoutStyle).toBe('one-page');
		expect({ ...changed, screens: { workout: changed.screens.workout } }).toEqual(defaultSetup);
		expect(defaultSetup.screens.workoutStyle).toBeUndefined();
	});
});
