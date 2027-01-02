import { describe, expect, test } from 'vitest';
import { toKg } from '../weight';
import { DEFAULT_BAR_KG, DEFAULT_PLATES_KG, platesPerSide } from './index';

const withDefaults = (weightKg: number) =>
	platesPerSide({ weightKg, barKg: DEFAULT_BAR_KG, platesKg: DEFAULT_PLATES_KG });

const cannotBeMade = { cannotBeMade: true };

test('the defaults are a 20 kg bar and the usual plates', () => {
	expect(DEFAULT_BAR_KG).toBe(20);
	expect(DEFAULT_PLATES_KG).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
});

describe('the plates for each side', () => {
	test('are listed heaviest first', () => {
		expect(withDefaults(100)).toEqual({ platesPerSideKg: [25, 15] });
		expect(withDefaults(142.5)).toEqual({ platesPerSideKg: [25, 25, 10, 1.25] });
	});

	test('are none when the weight is the bar', () => {
		expect(withDefaults(20)).toEqual({ platesPerSideKg: [] });
	});

	test.each([10, 19.9, 101, 21])("can't make %d kg with the defaults", (weightKg) => {
		expect(withDefaults(weightKg)).toEqual(cannotBeMade);
	});

	test('are found when starting with the heaviest fails', () => {
		expect(platesPerSide({ weightKg: 140, barKg: 20, platesKg: [50, 20] })).toEqual({
			platesPerSideKg: [20, 20, 20]
		});
	});

	test('have the heaviest first when several combinations work, whatever order they came in', () => {
		// 30 a side is also 20 + 10, 15 + 15 and 10 + 10 + 10.
		expect(platesPerSide({ weightKg: 80, barKg: 20, platesKg: [10, 15, 25, 20, 5] })).toEqual({
			platesPerSideKg: [25, 5]
		});
		// 48 a side: 25 + 23 can't be finished, so 20 is the heaviest that works, then 20 again.
		expect(platesPerSide({ weightKg: 96, barKg: 0, platesKg: [25, 20, 14, 8] })).toEqual({
			platesPerSideKg: [20, 20, 8]
		});
	});

	test('match the heaviest-first choice from trying everything', () => {
		const platesKg = [11, 7, 4, 3];
		/** Every combination that makes the sum, each heaviest first, in the order to prefer them. */
		const combinations = (sum: number, sizes: number[]): number[][] =>
			sum === 0
				? [[]]
				: sizes.flatMap((size, index) =>
						size > sum
							? []
							: combinations(sum - size, sizes.slice(index)).map((rest) => [size, ...rest])
					);

		for (let side = 0; side <= 40; side++) {
			const [best] = combinations(side, platesKg);
			expect(platesPerSide({ weightKg: 2 * side, barKg: 0, platesKg })).toEqual(
				best ? { platesPerSideKg: best } : cannotBeMade
			);
		}
	});

	test('allow for binary rounding in converted weights', () => {
		const lb = (weight: number) => toKg(weight, 'lb');

		expect(platesPerSide({ weightKg: lb(225), barKg: lb(45), platesKg: [lb(45)] })).toEqual({
			platesPerSideKg: [lb(45), lb(45)]
		});
		expect(
			platesPerSide({ weightKg: lb(47.5) + lb(5), barKg: lb(45), platesKg: [lb(2.5), lb(1.25)] })
		).toEqual({ platesPerSideKg: [lb(2.5), lb(1.25)] });
		expect(platesPerSide({ weightKg: 0.1 + 0.2, barKg: 0, platesKg: [0.15] })).toEqual({
			platesPerSideKg: [0.15]
		});
	});

	test.each([
		['1.25 kg plates', 2000, [1.25]],
		['the defaults', 2000, DEFAULT_PLATES_KG],
		['the defaults, which cannot make it', 1999, DEFAULT_PLATES_KG],
		['tiny plates', 2000, [0.03, 0.02]],
		['kg and lb plates, which cannot make it', 1999, [...DEFAULT_PLATES_KG, toKg(2.5, 'lb')]],
		['too many combinations to try', 1999.99, [0.25, toKg(0.25, 'lb'), 0.1234567]]
	])('are worked out without a noticeable wait for a huge weight with %s', (_, weightKg, sizes) => {
		const start = performance.now();
		platesPerSide({ weightKg, barKg: 20, platesKg: sizes });
		// Generous, for a busy machine.
		expect(performance.now() - start).toBeLessThan(2000);
	});

	test('reach 2000 kg with only 1.25 kg plates', () => {
		const result = platesPerSide({ weightKg: 2000, barKg: 20, platesKg: [1.25] });
		expect(result).toEqual({ platesPerSideKg: Array(792).fill(1.25) });
	});
});
