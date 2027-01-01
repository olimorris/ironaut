import { describe, expect, test } from 'vitest';
import { fullDaysBetween, nextDay, UNPLANNED_WORKOUT_DAY } from './rotation.ts';

describe('the next day', () => {
	const rotation = ['push', 'pull', 'legs'];

	test.each([
		{ done: [], next: 'push', why: "there's no history" },
		{ done: ['push'], next: 'pull', why: 'push was last' },
		{ done: ['push', 'pull', 'legs'], next: 'push', why: 'the rotation starts again' },
		{ done: ['push', 'legs'], next: 'push', why: 'it carries on from a day that was picked' },
		{ done: ['pull', 'arms'], next: 'push', why: "the last day isn't in the setup now" }
	])('is $next because $why', ({ done, next }) => {
		expect(nextDay({ rotation }, done)).toBe(next);
	});

	test.each([
		{ done: ['a', 'b', 'a'], next: 'c' },
		{ done: ['a', 'b', 'a', 'c', 'a'], next: 'b' },
		{ done: ['a'], next: 'b' }
	])('after $done, with a in the rotation twice, is $next', ({ done, next }) => {
		expect(nextDay({ rotation: ['a', 'b', 'a', 'c'] }, done)).toBe(next);
	});

	test('follows a day that comes twice in a row', () => {
		const programme = { rotation: ['a', 'a', 'b'] };

		expect(nextDay(programme, ['b', 'a'])).toBe('a');
		expect(nextDay(programme, ['b', 'a', 'a'])).toBe('b');
	});

	test.each([
		{ rotation, done: [] },
		{ rotation, done: ['push', 'pull'] },
		{ rotation: ['a', 'b', 'a', 'c'], done: ['a', 'b', 'a'] },
		{ rotation: ['a', 'b', 'a', 'c'], done: ['a', 'b', 'a', 'c', 'a'] }
	])('after $done is the same with unplanned workouts among them', ({ rotation, done }) => {
		const withUnplanned = [
			UNPLANNED_WORKOUT_DAY,
			...done.flatMap((day) => [day, UNPLANNED_WORKOUT_DAY, UNPLANNED_WORKOUT_DAY])
		];

		expect(nextDay({ rotation }, withUnplanned)).toBe(nextDay({ rotation }, done));
	});

	test('counts a day in the setup that has the key of an unplanned workout', () => {
		const day = { name: 'Mine', exercises: [] };
		const done = ['push', UNPLANNED_WORKOUT_DAY];

		expect(nextDay({ rotation: ['push', UNPLANNED_WORKOUT_DAY, 'legs'] }, done)).toBe('legs');
		// As after any day that's in the setup but not in the rotation.
		expect(nextDay({ rotation, days: { [UNPLANNED_WORKOUT_DAY]: day } }, done)).toBe('push');
	});
});

test.each([
	['2026-12-31', '2026-12-31', 0],
	['2026-12-30', '2026-12-31', 0],
	['2026-12-29', '2026-12-31', 1],
	['2026-12-29', '2027-01-02', 3]
])('between %s and %s there are %i full days', (earlier, later, days) => {
	expect(fullDaysBetween(earlier, later)).toBe(days);
});
