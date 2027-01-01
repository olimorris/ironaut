import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ExercisePicker, { type PickableExercise } from './ExercisePicker.svelte';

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

test.each(['zercher', 'abs', 'upper back', 'barbell'])('finds an exercise by %j', (query) => {
	expect(show(query)).toContain('Zercher Carry');
});

test('finds a hyphenated exercise by its joined spelling', () => {
	const pushUp = { ...custom, id: 'custom-3', name: 'Ring Push-Up' };

	const { body } = render(ExercisePicker, { props: { exercises: [pushUp], query: 'pushup' } });

	expect(body).toContain('Ring Push-Up');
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
