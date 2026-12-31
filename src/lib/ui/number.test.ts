import { expect, test } from 'vitest';
import { editable, less, more, parseNumber } from './number.ts';

test.each([
	['', null],
	['82.5', 82.5],
	['1,200', 1200],
	['82,5', 82.5],
	['1,25', 1.25],
	['82,', 82],
	['82.', 82],
	['1,000', 1000],
	['1,000.5', 1000.5],
	['1234,567', NaN],
	['1,000,5', NaN],
	['1,5.2', NaN],
	[',', NaN],
	['-1', NaN],
	['.', NaN]
])('reads "%s" as %s', (typed, value) => {
	expect(parseNumber(typed)).toBe(value);
});

test('a step goes to the next multiple, and never down to zero', () => {
	expect(more(11, 2.5)).toBe(12.5);
	expect(less(11, 2.5)).toBe(10);
	expect(more(0.2, 0.1)).toBe(0.3);
	expect(less(1, 1)).toBe(1);
});

test('a number is shown with at most two decimals', () => {
	expect(editable(null)).toBe('');
	expect(editable(2.456)).toBe('2.46');
});
