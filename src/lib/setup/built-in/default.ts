import type { Setup } from '../schema';

/** The setup new people start with, so it has to be a good programme without an agent. */
export const defaultSetup: Setup = {
	schema: 'ironaut/1',
	name: 'Push, Pull, Legs',
	programme: {
		rotation: ['push', 'pull', 'legs'],
		days: {
			push: {
				name: 'Push',
				exercises: [
					{
						exercise: 'barbell-bench-press',
						sets: 3,
						repRange: [6, 10],
						warmup: 'barbell',
						progression: 'double'
					},
					{
						exercise: 'dumbbell-shoulder-press',
						sets: 3,
						repRange: [8, 12],
						warmup: 'short',
						progression: 'double'
					},
					{
						exercise: 'incline-dumbbell-bench-press',
						sets: 3,
						repRange: [8, 12],
						progression: 'double'
					},
					{
						exercise: 'dumbbell-lateral-raise',
						sets: 3,
						repRange: [12, 15],
						progression: 'double'
					},
					{ exercise: 'triceps-pushdown', sets: 3, repRange: [10, 15], progression: 'double' }
				]
			},
			pull: {
				name: 'Pull',
				exercises: [
					{
						exercise: 'barbell-row',
						sets: 3,
						repRange: [6, 10],
						warmup: 'barbell',
						progression: 'double'
					},
					{
						exercise: 'lat-pulldown',
						sets: 3,
						repRange: [8, 12],
						warmup: 'short',
						progression: 'double'
					},
					{ exercise: 'seated-cable-row', sets: 3, repRange: [8, 12], progression: 'double' },
					{ exercise: 'face-pull', sets: 3, repRange: [12, 15], progression: 'double' },
					{ exercise: 'dumbbell-curl', sets: 3, repRange: [8, 12], progression: 'double' }
				]
			},
			legs: {
				name: 'Legs',
				exercises: [
					{
						exercise: 'barbell-squat',
						sets: 3,
						repRange: [6, 10],
						warmup: 'barbell',
						progression: 'double'
					},
					{
						exercise: 'romanian-deadlift',
						sets: 3,
						repRange: [8, 10],
						warmup: 'short',
						progression: 'double'
					},
					{ exercise: 'leg-press', sets: 3, repRange: [10, 12], progression: 'double' },
					{ exercise: 'lying-leg-curl', sets: 3, repRange: [10, 15], progression: 'double' },
					{ exercise: 'standing-calf-raise', sets: 4, repRange: [10, 15], progression: 'double' }
				]
			}
		}
	},
	warmups: {
		barbell: [
			{ percent: 50, reps: 8 },
			{ percent: 70, reps: 4 },
			{ percent: 85, reps: 2 }
		],
		short: [{ percent: 60, reps: 8 }]
	},
	progression: {
		double: [
			{ when: { declines: 2 }, then: { weight: 'hold', aimReps: 'last+1', flag: 'decline' } },
			{
				when: { allSetsAtLeast: 'range.max' },
				then: { weight: 'increase', aimReps: 'range.min', flag: 'weightUp' }
			},
			{ then: { weight: 'hold', aimReps: 'last+1' } }
		]
	},
	voice: {
		beforeSet: '{weight} for {aimReps}. Finish with a rep or two still in you.',
		weightUp: 'You reached the top of the rep range on {exercise}. Move up to {weight}.',
		decline: '{exercise} has gone down twice in a row. Check your sleep, food and rest.'
	},
	screens: {
		workout: [
			{ component: 'target', size: 'large', wording: '{weight} x {aimReps}' },
			{ component: 'last-time', sessions: 1 },
			{ component: 'warmup-list', open: false },
			{ component: 'cue', position: 'inline' },
			{ component: 'weight-stepper', size: 'medium' },
			{ component: 'rep-stepper', size: 'large', start: 'aimReps' },
			{ component: 'timer', kind: 'rest', seconds: 120, autoStart: true },
			{ component: 'up-next', shown: true, colour: 'muted' },
			{ component: 'done-button', size: 'large', position: 'bottom' }
		]
	}
};
