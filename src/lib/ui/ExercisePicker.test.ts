import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { exercises, searchExercises } from '../exercises/index.ts';
import ExercisePicker, { matchesQuery, type PickableExercise } from './ExercisePicker.svelte';

const custom: PickableExercise = {
	id: 'custom-1',
	name: 'Zercher Carry',
	equipment: 'barbell',
	mainMuscles: ['abs'],
	secondaryMuscles: ['upper-back'],
	isCustom: true,
	isHidden: false
};
const hidden = { ...custom, id: 'custom-2', name: 'Old Carry', isHidden: true };

const show = (query: string, onadd?: (name: string) => void) =>
	render(ExercisePicker, { props: { exercises: [custom, hidden], query, onadd } }).body;

test.each(['', 'row', 'front delts', 'FRONT-DELTS', 'dumbbell chest', 'nothing at all'])(
	'matches %j as the built-in search does',
	(query) => {
		const matched = exercises.filter((exercise) => matchesQuery(exercise, query));

		expect(matched).toEqual(searchExercises(query));
	}
);

test.each(['zercher', 'abs', 'upper back', 'barbell'])('finds an exercise by %j', (query) => {
	expect(show(query)).toContain('Zercher Carry');
});

test('marks custom exercises and leaves hidden ones out', () => {
	const body = show('');

	expect(body).toMatch(/class="tag[^"]*">Custom</);
	expect(body).not.toContain('Old Carry');
});

test('offers to add what a search did not find', () => {
	expect(show('  Sled Drag ', () => {})).toContain('Add “Sled Drag”');
	expect(show('zercher', () => {})).not.toContain('Add “');
	expect(show('Sled Drag')).not.toContain('Add “');
});
