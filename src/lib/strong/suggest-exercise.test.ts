import { describe, expect, test } from 'vitest';
import type { Exercise } from '#lib/exercises/index.ts';
import { suggestExercise } from './index.ts';

const ownExercise = (id: string, name: string, equipment: Exercise['equipment']): Exercise => ({
	id: `custom-${id}`,
	name,
	equipment,
	mainMuscles: ['chest'],
	secondaryMuscles: []
});

describe('built-in exercises', () => {
	test.each([
		['Bench Press (Barbell)', 'barbell-bench-press'],
		['Incline Bench Press (Dumbbell)', 'incline-dumbbell-bench-press'],
		['Chest Fly (Dumbbell)', 'dumbbell-fly'],
		['Triceps Pushdown (Cable - Straight Bar)', 'triceps-pushdown'],
		['Hanging Leg Raise', 'hanging-leg-raise'],
		['Cable Crunch', 'cable-crunch'],
		['Triceps Extension (Cable)', 'cable-overhead-triceps-extension'],
		['Seated Row (Cable)', 'seated-cable-row'],
		['Lat Pulldown (Cable)', 'lat-pulldown'],
		['Incline Curl (Dumbbell)', 'incline-dumbbell-curl'],
		['Hammer Curl (Dumbbell)', 'hammer-curl']
	])('suggests %s as %s', (strongName, id) => {
		expect(suggestExercise(strongName, [])?.id).toBe(id);
	});

	test.each([
		'Deadlift (Dumbbell)',
		'Incline Row (Dumbbell)',
		'Crunch (Stability Ball)',
		'Moon Hoist (Barbell)',
		// A barbell, dumbbell, machine and cable curl all fit.
		'Curl'
	])('suggests nothing for %s', (strongName) => {
		expect(suggestExercise(strongName, [])).toBeUndefined();
	});

	test('never takes a rope pushdown for the straight one', () => {
		expect(suggestExercise('Triceps Pushdown (Cable - Rope)', [])?.id).not.toBe('triceps-pushdown');
	});
});

describe("the person's own exercises", () => {
	test('suggests one with the same name, ahead of a built-in one', () => {
		const own = ownExercise('a', 'Chest Fly (Dumbbell)', 'dumbbell');
		expect(suggestExercise('Chest Fly (Dumbbell)', [own])).toBe(own);
	});

	test.each(['Barbell Zercher Carry', 'Carry Zercher', 'Zercher Carry - Barbell'])(
		'suggests "%s" when only word order and brackets differ',
		(name) => {
			const own = ownExercise('a', name, 'barbell');
			expect(suggestExercise('Zercher Carry (Barbell)', [own])).toBe(own);
		}
	);

	test('suggests nothing with other equipment', () => {
		const own = ownExercise('a', 'Zercher Carry', 'dumbbell');
		expect(suggestExercise('Zercher Carry (Barbell)', [own])).toBeUndefined();
	});

	test('suggests nothing when two fit equally well', () => {
		const own = [
			ownExercise('a', 'Carry Zercher', 'barbell'),
			ownExercise('b', 'Barbell Zercher Carry', 'barbell')
		];
		expect(suggestExercise('Zercher Carry (Barbell)', own)).toBeUndefined();
	});

	test('counts an exercise once when the list includes the built-in ones', () => {
		const builtIn = suggestExercise('Hammer Curl (Dumbbell)', [])!;
		expect(suggestExercise('Hammer Curl (Dumbbell)', [builtIn])).toBe(builtIn);
	});
});
