import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { fieldNumber, formatConverted, formatKg, toKg, WEIGHT_UNITS } from './weight.ts';

test('the units are kg and lb', () => {
	expect(WEIGHT_UNITS).toEqual(['kg', 'lb']);
});

test.each([
	[1.25, 'kg', '1.25 kg'],
	[80, 'kg', '80 kg'],
	[2.5, 'kg', '2.5 kg'],
	[22.6796185, 'kg', '22.68 kg'],
	[1000, 'kg', '1000 kg'],
	[0, 'lb', '0 lb'],
	[0.45359237, 'lb', '1 lb'],
	[32, 'lb', '70.55 lb']
] as const)('%d kg in %s shows as "%s"', (weightKg, unit, text) => {
	expect(formatKg(weightKg, unit)).toBe(text);
});

test("a weight that's already in the unit isn't converted again", () => {
	expect(formatConverted(45, 'lb')).toBe('45 lb');
	expect(formatConverted(32.504, 'kg')).toBe('32.5 kg');
});

test("the kg from a typed number isn't rounded", () => {
	expect(toKg(1, 'lb')).toBe(0.45359237);
	expect(toKg(45, 'lb')).toBeCloseTo(20.41165665, 10);
	expect(toKg(1.23456, 'kg')).toBe(1.23456);
});

test.each([45, 100, 2.5])('%d typed in lb shows as the same number again', (typed) => {
	const weightKg = toKg(typed, 'lb');

	expect(fieldNumber(weightKg, 'lb')).toBe(typed);
	expect(formatKg(weightKg, 'lb')).toBe(`${typed} lb`);
});

test("the module imports nothing, so it's safe in the browser", () => {
	expect(readFileSync('src/lib/weight.ts', 'utf8')).not.toMatch(/^import /m);
});
