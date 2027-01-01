import { describe, expect, test } from 'vitest';
import { describeRestTime, findSupersetPlace, labelSuperset } from './workouts.ts';

test.each([
	[90, 'Rest 1:30'],
	[0, 'No rest'],
	[[60, 0, 125], 'Rest by set: 1:00, 0:00, 2:05']
])('a rest of %j reads as "%s"', (restSeconds, words) => {
	expect(describeRestTime(restSeconds)).toBe(words);
});

describe('findSupersetPlace', () => {
	const exercises = [
		{ superset: 'a' },
		{ superset: 'a' },
		{ superset: 'b' },
		{ superset: 'b' },
		{}
	];
	const nameOf = (index: number) => `Number ${index}`;

	test('keeps two neighbouring supersets apart', () => {
		expect(findSupersetPlace(exercises, 1, nameOf)).toEqual({
			partnerNames: ['Number 0'],
			isFirst: false,
			isLast: true
		});
		expect(findSupersetPlace(exercises, 2, nameOf)).toEqual({
			partnerNames: ['Number 3'],
			isFirst: true,
			isLast: false
		});
	});

	test('is null outside a superset', () => {
		expect(findSupersetPlace(exercises, 4, nameOf)).toBeNull();
	});
});

test('a superset is labelled with all the other exercises in it', () => {
	const place = { partnerNames: ['Dip', 'Row', 'Curl'], isFirst: true, isLast: false };

	expect(labelSuperset(place)).toBe('Superset with Dip, Row and Curl');
});
