import { expect, test } from 'vitest';
import { targetText } from './target-text.ts';

const values = { exercise: 'Squat', unit: 'kg' as const };

test.each([
	[undefined, 80, 8, '80 kg x 8'],
	['  ', 80, 8, '80 kg x 8'],
	['Beat {weight}, then {weight} again', 32.5, 8, 'Beat 32.5 kg, then 32.5 kg again'],
	['{exercise}: {aimReps}', null, 8, 'Squat: 8'],
	['Beat {weight}', null, 8, 'Enter a starting weight'],
	['{weight} x {aimReps}', 80, null, '80 kg'],
	['Just lift', null, null, 'Just lift'],
	['{unknown} {weight}', 80, 8, '{unknown} 80 kg']
])('wording %j with weight %j and aim %j says %j', (wording, weight, aimReps, text) => {
	expect(targetText(wording, weight, { ...values, aimReps })).toBe(text);
});

test('braces in an exercise name are kept as they are', () => {
	expect(targetText('{exercise}', 80, { ...values, aimReps: 8, exercise: '{weight}' })).toBe(
		'{weight}'
	);
});
