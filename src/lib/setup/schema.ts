import { z } from 'zod';

// The one definition of the `ironaut/1` format. The types, the structural checks and the JSON
// Schema all come from it. Agents learn the format from the descriptions, so keep them exact.

/** Placeholders that `voice` messages and a target's `wording` can use, written as `{weight}`. */
export const MESSAGE_PLACEHOLDERS = ['weight', 'aimReps', 'exercise'] as const;

const PLACEHOLDER_HELP =
	'Can use the placeholders {weight} (the target weight), {aimReps} (the reps to aim for) and {exercise} (the exercise name).';

/** Replaces Zod's message for a wrong value, but leaves a missing field to the usual message. */
function wrongValueMessage(message: string) {
	return (issue: { input?: unknown }) => (issue.input === undefined ? undefined : message);
}

const wholeNumberFromOne = z.int().min(1);
const wholeNumberFromZero = z.int().min(0);
const nonEmptyText = z.string().min(1);

const exerciseInDay = z
	.strictObject({
		exercise: z
			.string()
			.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, {
				error: 'Must be an exercise ID: lowercase words or numbers joined by hyphens'
			})
			.describe('The exercise ID: lowercase words or numbers joined by hyphens.'),
		sets: wholeNumberFromOne.describe('How many working sets to do. Warm-up sets are extra.'),
		repRange: z
			.tuple([wholeNumberFromOne, wholeNumberFromOne], {
				error: wrongValueMessage('Must be [min, max], two whole numbers of 1 or more')
			})
			.refine(([min, max]) => min <= max, { error: 'The min must not be higher than the max' })
			// Zod leaves the length out of the JSON Schema, which would let [6, 8, 10] pass.
			.meta({
				description:
					'The full reps to work within, as [min, max]. The min must not be higher than the max. Use the same number twice for a fixed count, such as [5, 5].',
				minItems: 2,
				maxItems: 2
			}),
		toFailure: z.boolean().describe('Whether to take the working sets to failure.').optional(),
		warmup: z
			.string()
			.describe('The warm-up to do before the working sets: a name from `warmups`.')
			.optional(),
		progression: z
			.string()
			.describe('The rules that set the next target: a name from `progression`.'),
		note: nonEmptyText
			.describe(
				'A note pinned to this exercise, for form cues and machine settings, such as "Seat height 5". Plain text, not empty. It has no placeholders, so braces show as typed. Leave it out for no note.'
			)
			.optional(),
		restSeconds: z
			.union([wholeNumberFromZero, z.array(wholeNumberFromZero).min(1)], {
				error: wrongValueMessage(
					'Must be a whole number of seconds, 0 or more, or a list with one for each set'
				)
			})
			.describe(
				"How long to rest after the working sets of this exercise, in whole seconds, 0 or more. Give one number to rest that long after every set, such as 90, or a list with exactly one number for each of its `sets`, the last set included, such as [60, 60, 120] for 3 sets. 0 means no rest. In a superset there's one rest per round, after the set of the last exercise that has one in that round, with that exercise's length. The other exercises' `restSeconds` aren't used. It applies during a workout only on the one-page screen. Leave it out to use the rest `timer` in `screens.workout`, if there is one."
			)
			.optional(),
		superset: nonEmptyText
			.describe(
				'Puts this exercise in a superset. The value is a label of your choice, not empty, such as "a". Two or more exercises next to each other in a day with the same label are one superset. Its sets are done in turn: one set of each exercise, in the order listed, then round again until all the sets are done. The exercises can have different numbers of `sets`, and one that has finished its sets is skipped. Use a different label for each superset in a day. The same label in another day is a separate superset. It changes a workout only on the one-page screen. Leave it out for an exercise that is not in a superset.'
			)
			.optional()
	})
	.describe('An exercise to do on this day.');

const day = z
	.strictObject({
		name: nonEmptyText.describe('The name shown for the day, such as "Push".'),
		exercises: z.array(exerciseInDay).min(1).describe('The exercises, in the order to do them.')
	})
	.describe('One training day.');

const programme = z
	.strictObject({
		rotation: z
			.array(z.string().describe('A day key from `days`.'))
			.min(1)
			.describe(
				'The order of the training days, which repeats and is not tied to weekdays. A day can appear more than once.'
			),
		minRestDays: z
			.int()
			.min(0)
			.describe('The fewest rest days to leave between workouts.')
			.optional(),
		days: z
			.record(z.string(), day)
			.describe('The training days. Each key is a name of your choice, used in `rotation`.')
	})
	.describe('What to train: the days, their order, and the exercises, sets and rep ranges.');

const warmupStep = z
	.strictObject({
		percent: z
			.number()
			.gt(0)
			.lte(100)
			.describe('The weight for this step, as a percentage of the working weight.'),
		reps: wholeNumberFromOne.describe('The reps to do in this step.')
	})
	.describe('One warm-up set.');

const repThreshold = z.union([wholeNumberFromOne, z.enum(['range.min', 'range.max'])], {
	error: wrongValueMessage('Must be a whole number of 1 or more, "range.min" or "range.max"')
});

const ruleCondition = z
	.strictObject({
		allSetsAtLeast: repThreshold
			.describe(
				'True when every working set reached this many full reps. Give a number, or "range.min" or "range.max" for the ends of the exercise\'s rep range. Partials and rest-pause reps don\'t count.'
			)
			.optional(),
		anySetBelow: repThreshold
			.describe(
				'True when at least one working set fell short of this many full reps. Give a number, or "range.min" or "range.max" for the ends of the exercise\'s rep range. Partials and rest-pause reps don\'t count.'
			)
			.optional(),
		declines: wholeNumberFromOne
			.describe(
				"True after at least this many declines in a row. A decline is a lower weight, or fewer full reps at the same weight. Fewer reps after a weight increase isn't a decline. Only sessions with the same exercise, equipment and place in the workout are compared."
			)
			.optional(),
		sessionsAtWeight: wholeNumberFromOne
			.describe('True after at least this many sessions at the current weight.')
			.optional()
	})
	.refine((condition) => Object.values(condition).some((value) => value !== undefined), {
		error: 'Must have at least one condition'
	})
	// Zod can't turn the check above into JSON Schema, so state it again here.
	.meta({
		description:
			'When this rule applies. Give one or more conditions, and all of them must hold. Every rule except the last needs a `when`, and the last must not have one.',
		minProperties: 1
	});

const ruleResult = z
	.strictObject({
		weight: z
			.union(
				[
					z.enum(['hold', 'increase']),
					z.strictObject({
						reduce: z
							.number()
							.gt(0)
							.lt(100)
							.describe(
								'How much to take off the weight, as a percentage of it: above 0 and below 100.'
							)
					})
				],
				{ error: wrongValueMessage('Must be "hold", "increase" or { "reduce": <percent> }') }
			)
			.describe(
				'What happens to the weight. "hold" keeps it the same. "increase" moves to the next weight available on that equipment, and can\'t jump further. { "reduce": 10 } takes 10 percent off.'
			),
		aimReps: z
			.union([wholeNumberFromOne, z.enum(['range.min', 'range.max', 'last+1'])], {
				error: wrongValueMessage(
					'Must be a whole number of 1 or more, "range.min", "range.max" or "last+1"'
				)
			})
			.describe(
				'The full reps to aim for next. Give a number, "range.min" or "range.max" for the ends of the exercise\'s rep range, or "last+1" for one more than last time.'
			)
			.optional(),
		flag: z
			.string()
			.describe('A message to show when this rule applies: a name from `voice`.')
			.optional()
	})
	.describe('The next target to set when this rule applies.');

const progressionRule = z
	.strictObject({ when: ruleCondition.optional(), then: ruleResult })
	.describe('One rule: when the conditions hold, set this target.');

const size = z.enum(['small', 'medium', 'large']);
const position = z.enum(['top', 'inline', 'bottom']);

function component<Name extends string, Options extends z.ZodRawShape>(
	name: Name,
	purpose: string,
	options: Options
) {
	return z
		.strictObject({
			component: z.literal(name).describe('Which component this is.'),
			...options,
			colour: z
				.enum(['default', 'accent', 'muted'])
				.describe('The named colour to draw the component in.')
				.optional()
		})
		.describe(purpose);
}

const workoutComponents = [
	component(
		'target',
		'The weight and reps to beat. Tapping it edits the weight when the screen has no `weight-stepper`.',
		{
			size: size.describe('How large to draw the target.').optional(),
			wording: z
				.string()
				.describe(`The text to show for the target. ${PLACEHOLDER_HELP}`)
				.optional()
		}
	),
	component('last-time', 'The previous result on this equipment.', {
		sessions: wholeNumberFromOne.describe('How many previous sessions to show.').optional()
	}),
	component('warmup-list', 'The warm-up weights and reps.', {
		open: z
			.boolean()
			.describe('Whether the list starts open (true) or collapsed (false).')
			.optional()
	}),
	component('weight-stepper', 'Changes the weight.', {
		size: size.describe('How large to draw the weight stepper.').optional()
	}),
	component('rep-stepper', 'Records full reps.', {
		size: size.describe('How large to draw the rep stepper.').optional(),
		start: z
			.union([z.literal('aimReps'), wholeNumberFromZero], {
				error: wrongValueMessage('Must be "aimReps" or a whole number of 0 or more')
			})
			.describe('The reps the stepper starts at: "aimReps" for the reps to aim for, or a number.')
			.optional()
	}),
	component('extra-reps', 'Records partials and rest-pause reps, separately from full reps.', {
		shown: z
			.boolean()
			.describe('Whether the component is shown (true) or hidden (false).')
			.optional()
	}),
	component('timer', 'A rest or rest-pause countdown.', {
		kind: z
			.enum(['rest', 'rest-pause'])
			.describe(
				'What the countdown is for: "rest" between sets, or "rest-pause" for the short pause within a set.'
			)
			.optional(),
		seconds: wholeNumberFromOne.describe('The length of the countdown in seconds.').optional(),
		autoStart: z
			.boolean()
			.describe('Whether the countdown starts automatically (true) or when tapped (false).')
			.optional()
	}),
	component('cue', 'A coaching message from `voice`.', {
		position: position
			.describe(
				'Where the message goes: at the top of the screen, inline in the order listed, or at the bottom.'
			)
			.optional()
	}),
	component('up-next', 'The next exercise.', {
		shown: z
			.boolean()
			.describe('Whether the component is shown (true) or hidden (false).')
			.optional()
	}),
	component('done-button', 'Saves the set.', {
		size: size.describe('How large to draw the button.').optional(),
		position: position
			.describe(
				'Where the button goes: at the top of the screen, inline in the order listed, or at the bottom.'
			)
			.optional()
	})
] as const;

const componentNames = workoutComponents.map(({ shape }) => `"${shape.component.value}"`);

const workoutComponent = z.discriminatedUnion('component', workoutComponents, {
	error: (issue) =>
		issue.code === 'invalid_union' ? `Must be one of ${componentNames.join(', ')}` : undefined
});

export const setupSchema = z
	.strictObject({
		schema: z.literal('ironaut/1').describe('The version of the setup format.'),
		name: nonEmptyText.describe('The name of the setup.'),
		programme,
		warmups: z
			.record(z.string(), z.array(warmupStep).describe('The warm-up steps, in order.'))
			.describe(
				"Warm-ups to do before working sets. Each key is a name of your choice, used in an exercise's `warmup`. Can be empty."
			),
		progression: z
			.record(
				z.string(),
				z
					.array(progressionRule)
					.min(1)
					.describe(
						'Rules, read from top to bottom. The first match wins. The last rule has no `when`, so there is always a target.'
					)
			)
			.describe(
				"Rules that set the next target. Each key is a name of your choice, used in an exercise's `progression`."
			),
		voice: z
			.record(z.string(), z.string().describe(`The message text. ${PLACEHOLDER_HELP}`))
			.describe(
				"Messages the app shows. `beforeSet` is shown before a set. Any other key is a name of your choice, used in a rule's `flag`. Can be empty."
			),
		screens: z
			.strictObject({
				workout: z
					.array(workoutComponent)
					.describe(
						'The components on the workout screen, in order. Must include `rep-stepper`, `done-button`, and either `weight-stepper` or `target`. Undo, swap exercise and finish workout are always on screen, so they are not listed here.'
					),
				workoutStyle: z
					.enum(['one-page', 'one-set'])
					.describe(
						'How a workout is laid out. "one-page" puts the whole workout on one page. "one-set" shows one set at a time, on the screen that `workout` describes. Leaving it out means "one-page". `workout` and the components it must include are required with either style.'
					)
					.optional()
			})
			.describe('What each screen shows.')
	})
	.describe('An Ironaut setup: what a person trains, how targets progress and what the app shows.');

/** The JSON Schema for `ironaut/1`. It can't check references between parts; `validateSetup` does. */
export const setupJsonSchema = z.toJSONSchema(setupSchema);

export type Setup = z.infer<typeof setupSchema>;
export type Programme = z.infer<typeof programme>;
export type Day = z.infer<typeof day>;
export type ExerciseInDay = z.infer<typeof exerciseInDay>;
export type WarmupStep = z.infer<typeof warmupStep>;
export type ProgressionRule = z.infer<typeof progressionRule>;
export type RuleCondition = z.infer<typeof ruleCondition>;
export type RuleResult = z.infer<typeof ruleResult>;
export type WorkoutComponent = z.infer<typeof workoutComponent>;
