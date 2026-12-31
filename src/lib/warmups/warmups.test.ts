import { describe, expect, test } from 'vitest';
import { cases } from './cases.json';
import { workOutWarmupSets } from './index';

describe('warm-up sets', () => {
	test.each(cases)('$name', ({ warmup, warmups, targetWeight, availableWeights, expected }) => {
		expect(workOutWarmupSets({ warmup }, warmups, targetWeight, availableWeights)).toEqual(
			expected
		);
	});
});
