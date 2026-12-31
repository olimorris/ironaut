import { describe, expect, test } from 'vitest';
import { validateSetup } from '../setup';
import { exerciseIds, heavyDutySetup } from '../setup/fixtures';
import {
	heaviestAtOrBelow,
	nextTarget,
	nextWeightUp,
	type NextTarget,
	type NextTargetInput
} from './index';

type SharedCase = { name: string; input: NextTargetInput; expected: NextTarget };

const caseFiles = import.meta.glob<SharedCase[]>('./cases/*.json', {
	eager: true,
	import: 'default'
});
const sharedCases = Object.entries(caseFiles).flatMap(([file, cases]) =>
	cases.map((sharedCase) => ({ file, ...sharedCase }))
);

test.each(sharedCases)('$file: $name', ({ input, expected }) => {
	expect(nextTarget(input)).toStrictEqual(expected);
});

test.each(sharedCases)('$file: $name (is valid ironaut/1)', ({ input }) => {
	const setup = heavyDutySetup();
	const [exerciseInDay] = setup.programme.days.push.exercises;
	Object.assign(exerciseInDay, input.exercise);
	setup.progression = { double: [...input.rules] };
	setup.voice = Object.fromEntries(
		input.rules.flatMap(({ then }) => (then.flag === undefined ? [] : [[then.flag, 'A message']]))
	);

	expect(validateSetup(setup, exerciseIds)).toMatchObject({ ok: true });
});

test('a rule list with no match is an error', () => {
	const input: NextTargetInput = {
		...sharedCases[0].input,
		rules: [{ when: { declines: 1 }, then: { weight: 'hold' } }],
		history: [
			{
				sets: [
					{
						exercise: sharedCases[0].input.exercise.exercise,
						equipment: sharedCases[0].input.equipment,
						position: 1,
						isWarmup: false,
						weightKg: 32,
						fullReps: 8
					}
				]
			}
		]
	};
	expect(() => nextTarget(input)).toThrow('No progression rule matched');
});

describe('weight lookups', () => {
	const availableWeightsKg = [34, 30, 32];

	test.each([
		[29, 30],
		[30, 32],
		[31, 32],
		[34, undefined]
	])('the next weight up from %s kg is %s', (weightKg, expected) => {
		expect(nextWeightUp(weightKg, availableWeightsKg)).toBe(expected);
	});

	test.each([
		[29, undefined],
		[30, 30],
		[31, 30],
		[40, 34]
	])('the heaviest at or below %s kg is %s', (weightKg, expected) => {
		expect(heaviestAtOrBelow(weightKg, availableWeightsKg)).toBe(expected);
	});

	test('a tiny difference from arithmetic is the same weight', () => {
		expect(heaviestAtOrBelow(32 - 1e-9, availableWeightsKg)).toBe(32);
		expect(nextWeightUp(32 - 1e-9, availableWeightsKg)).toBe(34);
	});
});
