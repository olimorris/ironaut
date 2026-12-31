import type { ExerciseInDay, Setup } from '../schema';

function barbellLift(exercise: string, sets = 5): ExerciseInDay {
	return { exercise, sets, repRange: [5, 5], warmup: 'ramp', progression: 'linear' };
}

/**
 * Linear progression on two alternating days. Its screen leads with large steppers and recent
 * sessions, with no target. Its only coaching message explains a weight reduction.
 */
export const fiveByFiveExampleSetup: Setup = {
	schema: 'ironaut/1',
	name: '5x5',
	programme: {
		rotation: ['a', 'b'],
		minRestDays: 1,
		days: {
			a: {
				name: 'Workout A',
				exercises: [
					barbellLift('barbell-squat'),
					barbellLift('barbell-bench-press'),
					barbellLift('barbell-row')
				]
			},
			b: {
				name: 'Workout B',
				exercises: [
					barbellLift('barbell-squat'),
					barbellLift('overhead-press'),
					barbellLift('deadlift', 1)
				]
			}
		}
	},
	warmups: {
		ramp: [
			{ percent: 40, reps: 5 },
			{ percent: 60, reps: 3 },
			{ percent: 80, reps: 2 }
		]
	},
	progression: {
		linear: [
			{ when: { allSetsAtLeast: 5 }, then: { weight: 'increase', aimReps: 5 } },
			// A successful session moves the weight up, so three sessions at one weight have stalled.
			{
				when: { anySetBelow: 5, sessionsAtWeight: 3 },
				then: { weight: { reduce: 10 }, aimReps: 5, flag: 'reduced' }
			},
			{ then: { weight: 'hold', aimReps: 5 } }
		]
	},
	voice: {
		reduced: '{exercise} has stalled for three sessions. Drop to {weight} and build back up.'
	},
	screens: {
		workout: [
			{ component: 'cue', position: 'top' },
			{ component: 'weight-stepper', size: 'large', colour: 'accent' },
			{ component: 'rep-stepper', size: 'large', start: 'aimReps', colour: 'accent' },
			{ component: 'done-button', size: 'large', position: 'inline' },
			{ component: 'timer', kind: 'rest', seconds: 180, autoStart: true },
			{ component: 'last-time', sessions: 3 },
			{ component: 'warmup-list', open: false, colour: 'muted' },
			{ component: 'up-next', shown: true, colour: 'muted' }
		]
	}
};
