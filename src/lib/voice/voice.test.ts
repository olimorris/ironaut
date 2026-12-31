import { describe, expect, test } from 'vitest';
import { cases } from './cases.json';
import { fillMessage, type WeightUnit } from './index';

describe('filling in a message', () => {
	test.each(cases)('$name', ({ message, values, unit, expected }) => {
		expect(fillMessage(message, values, unit as WeightUnit)).toBe(expected);
	});
});
