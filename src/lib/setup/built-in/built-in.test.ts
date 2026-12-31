import { describe, expect, test } from 'vitest';
import { exerciseIds } from '../../exercises';
import {
	defaultSetup,
	fiveByFiveExampleSetup,
	heavyDutyExampleSetup,
	validateSetup,
	type Setup
} from '../index';

const exercisesIn = (setup: Setup) =>
	Object.values(setup.programme.days).flatMap((day) => day.exercises);

const workoutComponentsIn = (setup: Setup) =>
	setup.screens.workout.map(({ component }) => component);

function expectValidWithBuiltInExercises(setup: Setup) {
	expect(validateSetup(setup, exerciseIds)).toEqual({ ok: true, setup });
}

const flagsIn = (setup: Setup) =>
	Object.values(setup.progression)
		.flat()
		.flatMap(({ then }) => then.flag ?? []);

test.each([
	['default', defaultSetup],
	['Heavy Duty', heavyDutyExampleSetup],
	['5x5', fiveByFiveExampleSetup]
])('%s setup has a cue on its workout screen if its rules flag a message', (_name, setup) => {
	const canShowMessages = workoutComponentsIn(setup).includes('cue');

	expect(flagsIn(setup).length === 0 || canShowMessages).toBe(true);
});

describe('default setup', () => {
	test('passes the validator using only built-in exercises', () => {
		expectValidWithBuiltInExercises(defaultSetup);
	});

	test('rotates Push, Pull and Legs with double progression, warm-ups and messages', () => {
		const { rotation, days } = defaultSetup.programme;

		expect(rotation.map((key) => days[key].name)).toEqual(['Push', 'Pull', 'Legs']);
		expect(exercisesIn(defaultSetup).every((e) => e.progression === 'double')).toBe(true);
		expect(exercisesIn(defaultSetup).some((e) => e.warmup)).toBe(true);
		expect(defaultSetup.voice.beforeSet).toBeDefined();
		expect(workoutComponentsIn(defaultSetup)).toContain('warmup-list');
		expect(workoutComponentsIn(defaultSetup)).toContain('cue');
	});
});

describe('Heavy Duty setup', () => {
	test('passes the validator using only built-in exercises', () => {
		expectValidWithBuiltInExercises(heavyDutyExampleSetup);
	});

	test('does one set to failure, rests between workouts and flags repeated declines', () => {
		expect(exercisesIn(heavyDutyExampleSetup).every((e) => e.sets === 1 && e.toFailure)).toBe(true);
		expect(heavyDutyExampleSetup.programme.minRestDays).toBeGreaterThanOrEqual(1);
		expect(heavyDutyExampleSetup.progression.double[0]).toMatchObject({
			when: { declines: 2 },
			then: { flag: 'decline' }
		});
	});
});

describe('5x5 setup', () => {
	test('passes the validator using only built-in exercises', () => {
		expectValidWithBuiltInExercises(fiveByFiveExampleSetup);
	});

	test('alternates two days, adding weight after 5s and reducing it after repeated failures', () => {
		expect(fiveByFiveExampleSetup.programme.rotation).toEqual(['a', 'b']);
		expect(fiveByFiveExampleSetup.progression.linear).toMatchObject([
			{ when: { allSetsAtLeast: 5 }, then: { weight: 'increase' } },
			{ when: { anySetBelow: 5, sessionsAtWeight: 3 }, then: { weight: { reduce: 10 } } },
			{ then: { weight: 'hold' } }
		]);
	});

	test.each([
		['default', defaultSetup],
		['Heavy Duty', heavyDutyExampleSetup]
	])('has a different workout screen from the %s setup', (_name, other) => {
		expect(workoutComponentsIn(fiveByFiveExampleSetup)).not.toEqual(workoutComponentsIn(other));
		expect(workoutComponentsIn(fiveByFiveExampleSetup)).not.toContain('target');
		expect(workoutComponentsIn(other)).toContain('target');
	});
});
