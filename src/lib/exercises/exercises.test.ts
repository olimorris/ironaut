import { describe, expect, it } from 'vitest';
import { EQUIPMENT_TYPES, MUSCLES, exercises, findExercise, searchExercises } from './index';

const ids = exercises.map((exercise) => exercise.id);

function idsFor(query: string) {
	return searchExercises(query).map((exercise) => exercise.id);
}

describe('the exercise library', () => {
	it('has no repeated ID', () => {
		const repeated = ids.filter((id, index) => ids.indexOf(id) !== index);
		expect(repeated).toEqual([]);
	});

	it('has only kebab-case IDs', () => {
		const malformed = ids.filter((id) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id));
		expect(malformed).toEqual([]);
	});

	it.each(exercises)('describes $id fully', (exercise) => {
		const muscles = [...exercise.mainMuscles, ...exercise.secondaryMuscles];
		expect(exercise.name.trim()).not.toBe('');
		expect(EQUIPMENT_TYPES).toContain(exercise.equipment);
		expect(exercise.mainMuscles.length).toBeGreaterThan(0);
		expect(MUSCLES).toEqual(expect.arrayContaining(muscles));
		expect(new Set(muscles).size).toBe(muscles.length);
	});

	it.each(MUSCLES)('has an exercise that mainly works %s', (muscle) => {
		expect(exercises.some((exercise) => exercise.mainMuscles.includes(muscle))).toBe(true);
	});

	it('finds an exercise by its ID', () => {
		expect(findExercise('deadlift')?.name).toBe('Deadlift');
		expect(findExercise('no-such-exercise')).toBeUndefined();
	});
});

describe('searchExercises', () => {
	it('finds every bench press for "bench"', () => {
		const benchPresses = exercises
			.filter((exercise) => exercise.name.includes('Bench Press'))
			.map((exercise) => exercise.id);
		expect(benchPresses.length).toBeGreaterThan(5);
		expect(idsFor('bench')).toEqual(expect.arrayContaining(benchPresses));
	});

	it('ignores case', () => {
		expect(idsFor('BeNcH')).toEqual(idsFor('bench'));
	});

	it('finds exercises by main or secondary muscle', () => {
		expect(idsFor('Triceps')).toContain('triceps-pushdown');
		expect(idsFor('Triceps')).toContain('barbell-bench-press');
		expect(idsFor('front delts')).toContain('overhead-press');
	});

	it('finds exercises by equipment type', () => {
		const cableIds = exercises
			.filter((exercise) => exercise.equipment === 'cable')
			.map((exercise) => exercise.id);
		expect(idsFor('Cable')).toEqual(expect.arrayContaining(cableIds));
	});

	it('needs every word of the query to match', () => {
		expect(idsFor('dumbbell bench press')).toEqual([
			'dumbbell-bench-press',
			'incline-dumbbell-bench-press',
			'decline-dumbbell-bench-press'
		]);
	});

	it('matches from the start of a word', () => {
		expect(idsFor('row')).toContain('barbell-row');
		expect(idsFor('ell')).toEqual([]);
	});

	it.each([
		['pushup', ['push-up', 'diamond-push-up']],
		['pullup', ['pull-up', 'assisted-pull-up']],
		['situp', ['sit-up']]
	])('finds hyphenated names for "%s"', (query, expected) => {
		expect(idsFor(query)).toEqual(expect.arrayContaining(expected));
	});

	it('does not take "pushup" to mean "pushdown"', () => {
		expect(idsFor('pushup')).not.toContain('triceps-pushdown');
	});

	it('still finds hyphenated names by their separate words', () => {
		expect(idsFor('push up')).toContain('push-up');
		expect(idsFor('PUSH-UP')).toContain('push-up');
	});

	it('does not join words separated by spaces', () => {
		expect(idsFor('benchpress')).toEqual([]);
	});

	it('returns everything for an empty query', () => {
		expect(searchExercises('  ')).toHaveLength(exercises.length);
	});
});
