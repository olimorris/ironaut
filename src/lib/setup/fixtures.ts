import type { Setup } from './schema';

// Small setups for tests. They aren't the app's default or example setups.

export const exerciseIds: ReadonlySet<string> = new Set([
	'dumbbell-bench-press',
	'barbell-squat',
	'barbell-bench-press',
	'barbell-row',
	'deadlift'
]);

export function heavyDutySetup(): Setup {
	return {
		schema: 'ironaut/1',
		name: 'Heavy Duty',
		programme: {
			rotation: ['push'],
			minRestDays: 1,
			days: {
				push: {
					name: 'Push',
					exercises: [
						{
							exercise: 'dumbbell-bench-press',
							sets: 1,
							repRange: [6, 8],
							toFailure: true,
							warmup: 'two-step',
							progression: 'double'
						}
					]
				}
			}
		},
		warmups: {
			'two-step': [
				{ percent: 50, reps: 6 },
				{ percent: 70, reps: 3 }
			]
		},
		progression: {
			double: [
				{ when: { declines: 2 }, then: { weight: 'hold', flag: 'decline' } },
				{
					when: { allSetsAtLeast: 'range.max' },
					then: { weight: 'increase', aimReps: 'range.min' }
				},
				{ then: { weight: 'hold', aimReps: 'last+1' } }
			]
		},
		voice: {
			beforeSet: '{weight} for {aimReps}. Control the negative.',
			decline: 'Two sessions down on {exercise}. Check your recovery.'
		},
		screens: {
			workout: [
				{ component: 'target', size: 'large', wording: 'Beat {weight} x {aimReps}' },
				{ component: 'last-time' },
				{ component: 'warmup-list', open: true },
				{ component: 'cue', position: 'inline' },
				{ component: 'rep-stepper', start: 'aimReps' },
				{ component: 'extra-reps', shown: true },
				{ component: 'done-button', size: 'large' }
			]
		}
	};
}

export function fiveByFiveSetup(): Setup {
	return {
		schema: 'ironaut/1',
		name: '5x5',
		programme: {
			rotation: ['a', 'b'],
			days: {
				a: {
					name: 'Workout A',
					exercises: [
						{ exercise: 'barbell-squat', sets: 5, repRange: [5, 5], progression: 'linear' },
						{ exercise: 'barbell-bench-press', sets: 5, repRange: [5, 5], progression: 'linear' }
					]
				},
				b: {
					name: 'Workout B',
					exercises: [
						{ exercise: 'barbell-row', sets: 5, repRange: [5, 5], progression: 'linear' },
						{ exercise: 'deadlift', sets: 1, repRange: [5, 5], progression: 'linear' }
					]
				}
			}
		},
		warmups: {},
		progression: {
			linear: [
				{ when: { allSetsAtLeast: 5 }, then: { weight: 'increase', aimReps: 5 } },
				{
					when: { anySetBelow: 'range.min', sessionsAtWeight: 3 },
					then: { weight: { reduce: 10 }, aimReps: 'range.min' }
				},
				{ then: { weight: 'hold', aimReps: 'range.max' } }
			]
		},
		voice: {},
		screens: {
			workout: [
				{ component: 'weight-stepper', size: 'medium', colour: 'accent' },
				{ component: 'rep-stepper', size: 'large', start: 0 },
				{ component: 'timer', kind: 'rest', seconds: 180, autoStart: true },
				{ component: 'up-next', shown: true, colour: 'muted' },
				{ component: 'done-button', position: 'bottom' }
			]
		}
	};
}

/** 5x5 with a superset on its first day, and every optional field that the other two leave out. */
export function supersetSetup(): Setup {
	const setup = fiveByFiveSetup();
	const [squat, bench] = setup.programme.days.a.exercises;
	Object.assign(squat, { note: 'Rack height {5}', restSeconds: 0, superset: 'a' });
	Object.assign(bench, { restSeconds: [60, 60, 60, 60, 120], superset: 'a' });
	setup.screens.workoutStyle = 'one-page';
	return setup;
}
