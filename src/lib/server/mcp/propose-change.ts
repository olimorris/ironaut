import { z } from 'zod';
import { PROPOSE, READ } from '../oauth/scopes.ts';
import { proposeSetup, type Revision } from '../setups/index.ts';
import type { SetupError } from '../../setup/index.ts';
import { ADDS_ONLY, defineTool, Refused } from './define-tool.ts';

const NEXT_STEP =
	'Nothing has changed yet. Tell the person what this would change, and that they have to approve ' +
	'it themselves on the Setup screen in Ironaut. No tool can approve it for them.';

export const proposeChange = defineTool({
	name: 'propose_change',
	title: 'Propose a setup change',
	description:
		"Suggests a new setup for this person, to replace the one they train with. It's saved as a " +
		'proposal, and changes nothing until the person approves it in Ironaut. Send the whole setup, ' +
		'not only the parts that change. First call get_schema for the format, get_setup for the ' +
		'current setup and its revision, and search_exercises for exercise IDs. If anything is wrong ' +
		'the reply names each field to fix and nothing is saved, so fix them all and call this again. ' +
		'Each successful call adds another proposal. To see how one would have changed recent targets, ' +
		'use preview_change.',
	requiredScopes: [READ, PROPOSE],
	annotations: { ...ADDS_ONLY, idempotentHint: false },
	input: z.strictObject({
		baseRevision: z
			.int()
			.min(1)
			.describe(
				"The `revision` from get_setup that this change was written for. It's refused if the " +
					'setup has changed since.'
			),
		setup: z
			.record(z.string(), z.unknown(), {
				error: 'Send the whole setup as a JSON object, not as text'
			})
			.describe('The whole new setup, in the format that get_schema returns')
	}),
	output: z.object({
		proposalId: z.number().describe('What preview_change takes as `proposalId`'),
		changes: z
			.array(z.string())
			.describe(
				'What the proposal changes in the current setup, in plain English. The person sees the ' +
					"same list when they decide. It's empty if the two setups are the same."
			),
		nextStep: z.string().describe('What has to happen before the change takes effect')
	}),
	run(db, userId, { baseRevision, setup }) {
		const result = proposeSetup(db, userId, { baseRevision, setup });
		if ('outOfDate' in result) throw outOfDateRefusal(baseRevision, result.outOfDate);
		if ('errors' in result) throw invalidRefusal(result.errors);

		const { id, changes } = result.proposal;
		return { proposalId: id, changes, nextStep: NEXT_STEP };
	}
});

/** Holds the current setup, so that the agent can redo its change without another call. */
function outOfDateRefusal(baseRevision: number, { revision, setup }: Revision) {
	return new Refused(
		`baseRevision: Nothing was saved, because ${baseRevision} isn't the current revision. ` +
			`Make your change to the current setup below, and send it with baseRevision ${revision}.\n` +
			JSON.stringify({ revision, setup })
	);
}

function invalidRefusal(errors: readonly SetupError[]) {
	const lines = errors.map(({ path, message }) => `${path || 'setup'}: ${message}`);
	return new Refused(
		'Nothing was saved, because the setup is invalid. Fix each field below and send the whole ' +
			// `validateSetup` leaves the references until the structure is right.
			'setup again. Names and IDs are only checked once the format is right, so fixing the format ' +
			`can bring up more.\n${lines.join('\n')}`
	);
}
