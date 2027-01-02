import { expect, test } from 'vitest';
import { loadPictureKey, planScreen, replacementFor, startingReps } from './screen-plan.ts';

const inlineNames = (workout: unknown) =>
	planScreen(workout).inline.map(({ entry }) => entry.component);

test.each([
	['weight', [{ component: 'rep-stepper' }, { component: 'done-button' }]],
	['reps', [{ component: 'weight-stepper' }, { component: 'done-button' }]],
	['save', [{ component: 'weight-stepper' }, { component: 'rep-stepper' }]]
])('a missing way to enter %s is added where it belongs', (_, workout) => {
	expect(inlineNames(workout)).toEqual(['weight-stepper', 'rep-stepper', 'done-button']);
});

test('a target is enough to enter the weight', () => {
	const plan = planScreen([
		{ component: 'target' },
		{ component: 'rep-stepper' },
		{ component: 'done-button', position: 'bottom' }
	]);

	expect(plan.targetEditsWeight).toBe(true);
	expect(plan.inline.map(({ entry }) => entry.component)).toEqual(['target', 'rep-stepper']);
	expect(plan.bottom).toHaveLength(1);
});

test('entries keep their keys when they move, and repeated ones have different keys', () => {
	const target = { component: 'target' };
	const reps = { component: 'rep-stepper' };
	const keysOf = (workout: unknown) => planScreen(workout).inline.map(({ key }) => key);
	const keys = keysOf([target, reps, reps]);

	expect(new Set(keys).size).toBe(keys.length);
	expect(new Set(keysOf([reps, reps, target]))).toEqual(new Set(keys));
});

test('one of two rep steppers can throw without being replaced, but not both', () => {
	const plan = planScreen([
		{ component: 'rep-stepper', size: 'large' },
		{ component: 'rep-stepper', size: 'small' }
	]);
	const [large, small] = plan.inline.filter(({ entry }) => entry.component === 'rep-stepper');
	const bothKeys = [large.key, small.key];

	expect(replacementFor(large, plan, [large.key])).toBeUndefined();
	expect(replacementFor(large, plan, bothKeys)?.entry).toEqual({ component: 'rep-stepper' });
	expect(replacementFor(small, plan, bothKeys)).toBeUndefined();
});

test.each([
	['the aim by default', [{ component: 'rep-stepper' }], 8],
	['the aim when asked', [{ component: 'rep-stepper', start: 'aimReps' }], 8],
	['a number', [{ component: 'rep-stepper', start: 0 }], 0],
	['the aim when the option is bad', [{ component: 'rep-stepper', start: 'lots' }], 8],
	['the aim when there is no list', undefined, 8]
])('reps start at %s', (_, workout, reps) => {
	expect(startingReps(workout, 8)).toBe(reps);
});

test('the load picture moves with the weight control when one throws', () => {
	const plan = planScreen([
		{ component: 'weight-stepper', size: 'large' },
		{ component: 'weight-stepper' }
	]);
	const [first, second] = plan.inline;

	expect(loadPictureKey(plan, [])).toBe(first.key);
	expect(loadPictureKey(plan, [first.key])).toBe(second.key);
	const bothKeys = [first.key, second.key];
	expect(loadPictureKey(plan, bothKeys)).toBe(replacementFor(first, plan, bothKeys)?.key);
});

test('reps start empty when there is no aim', () => {
	expect(startingReps([{ component: 'rep-stepper' }], null)).toBeNull();
});
