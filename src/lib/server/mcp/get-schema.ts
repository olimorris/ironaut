import { z } from 'zod';
import {
	defaultSetup,
	fiveByFiveExampleSetup,
	heavyDutyExampleSetup,
	setupJsonSchema
} from '../../setup/index.ts';
import { READ } from '../oauth/scopes.ts';
import { defineTool, READS_ONLY } from './define-tool.ts';

/**
 * What the JSON Schema can't say: the rules that `validateSetup` checks, which have to stay in step
 * with `references.ts`, and warnings about how progression rules behave.
 */
const EXTRA_RULES = [
	'Every day in `programme.rotation` has to be a key in `programme.days`.',
	"Every exercise's `exercise` has to be the ID of an exercise this person can use. The IDs in the examples are all built in. Find others with search_exercises, and never make one up.",
	"An exercise's `warmup`, if it has one, has to be a key in `warmups`. Its `progression` has to be a key in `progression`.",
	'In each list of progression rules, the last rule must leave out `when`, and every other rule must have one. The first rule whose conditions all hold is used, so put the most specific first.',
	"A rule's `flag`, if it has one, has to be a key in `voice`.",
	'A weight reduction set by a rule counts as a decline. So a rule with `declines` that reduces the weight can trigger again at the next session and keep reducing. For declines, use `"hold"` with a `flag`, as the default and Heavy Duty examples do.',
	'The first number in `repRange` must not be higher than the second.',
	"If an exercise's `restSeconds` is a list, it has to have exactly one number for each of its `sets`.",
	'A `superset` label has to be on two or more exercises in the same day, all next to each other. Two supersets in one day need different labels. The same label in two days is two separate supersets.',
	"An exercise's `note` shows during a workout only on the one-page screen. Tell the person so if you propose a note and their setup uses the other screen. The one-page screen doesn't use the components in `screens.workout`, except that the `seconds` of the first `rest` timer is the rest for an exercise with no `restSeconds`.",
	'`restSeconds` and `superset` apply during a workout only on the one-page screen. Tell the person so if you propose them and their setup uses the other screen.',
	'Text in `voice`, and the `wording` of a `target`, can use only the placeholders {weight}, {aimReps} and {exercise}.',
	'`screens.workout` has to include `rep-stepper`, `done-button`, and either `weight-stepper` or `target`. Include `cue` if the setup has messages in `voice`, or they have nowhere to show.',
	"A setup never holds weights to lift, equipment or workout history. Ironaut works out each weight from the person's history, the rules and the weights their equipment has."
];

export const getSchema = defineTool({
	name: 'get_schema',
	title: 'Get the setup format',
	description:
		'Returns everything needed to write a valid Ironaut setup: the format, the rules the format ' +
		"can't express, and three complete examples. A setup is one JSON document that says what a " +
		'person trains, how their targets progress and what the workout screen shows. Call this before ' +
		"you write or change a setup. It's the same for everyone, so once in a conversation is enough. " +
		"For this person's own setup, use get_setup.",
	requiredScopes: [READ],
	annotations: READS_ONLY,
	input: z.strictObject({}),
	output: z.object({
		format: z
			.record(z.string(), z.unknown())
			.describe(
				'The setup format as a JSON Schema. The components for the workout screen, with their options, are under `screens`. The conditions and results for rules are under `progression`.'
			),
		extraRules: z
			.array(z.string())
			.describe(
				"What the JSON Schema can't express: rules that a setup also has to follow, and warnings about how progression rules behave"
			),
		examples: z
			.array(
				z.object({
					about: z.string().describe('The kind of training this example is for'),
					setup: z.record(z.string(), z.unknown()).describe('A complete, valid setup')
				})
			)
			.describe('Complete setups to learn from or start from')
	}),
	run: () => ({
		format: setupJsonSchema,
		extraRules: EXTRA_RULES,
		examples: [
			{
				about:
					'The default that everyone starts with: push, pull and legs days, adding reps and then weight',
				setup: defaultSetup
			},
			{
				about: 'Heavy Duty: one working set to failure for each exercise, with rest days between',
				setup: heavyDutyExampleSetup
			},
			{
				about:
					'5x5: two alternating days of barbell lifts, adding weight after each success and taking 10% off after a stall',
				setup: fiveByFiveExampleSetup
			}
		]
	})
});
