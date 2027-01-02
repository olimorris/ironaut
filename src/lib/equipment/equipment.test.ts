import { describe, expect, test } from 'vitest';
import {
	nextWeightDown,
	nextWeightUp,
	readEquipmentChange,
	readNewEquipment,
	weightsOf,
	type Weights
} from './index';

const of = (weights: Weights) => weightsOf({ weights });

describe('the weights of a piece', () => {
	test('runs from the lowest to the highest in steps', () => {
		expect(of({ lowestKg: 20, highestKg: 30, stepKg: 2.5 })).toEqual([20, 22.5, 25, 27.5, 30]);
	});

	test('has no binary rounding, and keeps the highest', () => {
		expect(of({ lowestKg: 0.1, highestKg: 0.4, stepKg: 0.1 })).toEqual([0.1, 0.2, 0.3, 0.4]);
	});

	test("stops below a highest weight that isn't on a step", () => {
		expect(of({ lowestKg: 5, highestKg: 14, stepKg: 5 })).toEqual([5, 10]);
	});

	test('sorts a list and drops repeats', () => {
		expect(of({ listKg: [10, 2.5, 10, 5] })).toEqual([2.5, 5, 10]);
	});

	test('gives the next one up or down', () => {
		const weights = [5, 10, 17.5];

		expect([nextWeightUp(10, weights), nextWeightDown(10, weights)]).toEqual([17.5, 5]);
		expect([nextWeightUp(12, weights), nextWeightDown(12, weights)]).toEqual([17.5, 10]);
		expect([nextWeightUp(17.5, weights), nextWeightDown(5, weights)]).toEqual([
			undefined,
			undefined
		]);
	});
});

describe('input', () => {
	const piece = { name: 'Bar', type: 'barbell', weights: { listKg: [20] } };
	const range = { lowestKg: 20, highestKg: 100, stepKg: 2.5 };

	test('is accepted, with the name trimmed and the list sorted', () => {
		expect(
			readNewEquipment({ ...piece, name: ' Bar ', weights: { listKg: [30, 20, 30] } })
		).toEqual({ value: { ...piece, weights: { listKg: [20, 30] } } });
	});

	test.each([
		['body', undefined],
		['body', []],
		['name', { ...piece, name: '  ' }],
		['name', { ...piece, name: 'x'.repeat(101) }],
		['type', { ...piece, type: 'kettlebell' }],
		['weights', { name: 'Bar', type: 'barbell' }],
		['weights', { ...piece, weights: 20 }],
		['weights.lowestKg', { ...piece, weights: { ...range, lowestKg: -1 } }],
		['weights.highestKg', { ...piece, weights: { ...range, highestKg: 10 } }],
		['weights.highestKg', { ...piece, weights: { lowestKg: 1, stepKg: 1 } }],
		['weights.stepKg', { ...piece, weights: { ...range, stepKg: 0 } }],
		['weights.stepKg', { ...piece, weights: { ...range, stepKg: 0.001 } }],
		['weights.listKg', { ...piece, weights: { listKg: [] } }],
		['weights.listKg', { ...piece, weights: { listKg: [5, '10'] } }],
		['weights.stepKg', { ...piece, weights: { listKg: [5], stepKg: 1 } }],
		['barKg', { ...piece, barKg: -1 }],
		['barKg', { ...piece, barKg: 2001 }],
		['barKg', { ...piece, barKg: null }],
		['barKg', { ...piece, type: 'cable', barKg: 20 }],
		['userId', { ...piece, userId: 2 }]
	])('names %s when it is wrong', (field, input) => {
		expect(readNewEquipment(input)).toEqual({
			problem: { field, message: expect.any(String) }
		});
	});

	test('takes a bar weight for a barbell', () => {
		expect(readNewEquipment({ ...piece, barKg: 0 })).toEqual({ value: { ...piece, barKg: 0 } });
		expect(readEquipmentChange({ barKg: 15 })).toEqual({ value: { barKg: 15 } });
	});

	test("can't change the type", () => {
		expect(readEquipmentChange({ type: 'cable' })).toMatchObject({ problem: { field: 'type' } });
	});
});
