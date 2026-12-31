import type { Setup } from '../schema';

/**
 * High-intensity training after the Heavy Duty example in the v1 spec: one working set to failure,
 * few exercises and at least a day's rest between workouts.
 */
export const heavyDutyExampleSetup: Setup = {
	schema: 'ironaut/1',
	name: 'Heavy Duty PPL',
	programme: {
		rotation: ['push', 'pull', 'legs'],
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
					},
					{
						exercise: 'machine-lateral-raise',
						sets: 1,
						repRange: [8, 12],
						toFailure: true,
						progression: 'double'
					},
					{
						exercise: 'triceps-pushdown',
						sets: 1,
						repRange: [8, 12],
						toFailure: true,
						progression: 'double'
					}
				]
			},
			pull: {
				name: 'Pull',
				exercises: [
					{
						exercise: 'underhand-lat-pulldown',
						sets: 1,
						repRange: [6, 8],
						toFailure: true,
						warmup: 'two-step',
						progression: 'double'
					},
					{
						exercise: 'machine-row',
						sets: 1,
						repRange: [6, 8],
						toFailure: true,
						progression: 'double'
					},
					{
						exercise: 'deadlift',
						sets: 1,
						repRange: [5, 8],
						toFailure: true,
						warmup: 'two-step',
						progression: 'double'
					}
				]
			},
			legs: {
				name: 'Legs',
				exercises: [
					{
						exercise: 'leg-extension',
						sets: 1,
						repRange: [8, 12],
						toFailure: true,
						warmup: 'two-step',
						progression: 'double'
					},
					{
						exercise: 'leg-press',
						sets: 1,
						repRange: [8, 12],
						toFailure: true,
						warmup: 'two-step',
						progression: 'double'
					},
					{
						exercise: 'standing-calf-raise',
						sets: 1,
						repRange: [12, 15],
						toFailure: true,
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
			{ when: { declines: 2 }, then: { weight: 'hold', aimReps: 'last+1', flag: 'decline' } },
			{ when: { allSetsAtLeast: 'range.max' }, then: { weight: 'increase', aimReps: 'range.min' } },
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
			{ component: 'timer', kind: 'rest-pause', seconds: 15, autoStart: false },
			{ component: 'done-button', size: 'large' }
		]
	}
};
