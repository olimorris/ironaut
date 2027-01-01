import { z } from 'zod';
import { PROPOSE, READ } from '../oauth/scopes.ts';
import { proposeSetup, type Proposal, type Revision } from '../setups/index.ts';
import type { SetupError } from '../../setup/index.ts';
import { ADDS_ONLY, defineTool, Refused } from './define-tool.ts';
import { isRepeat, requestId } from './repeats.ts';

const NEXT_STEPS = {
	waiting:
		'Nothing has changed yet. Tell the person what this would change, and that they have to approve ' +
		'it themselves on the Setup screen in Ironaut. No tool can approve it for them.',
	outOfDate:
		"This proposal can't be approved any more, because the setup or its format has changed since. " +
		'If the person still wants the change, call get_setup, make the change to that setup, and ' +
		'propose it with a new requestId.',
	approved:
		'The person has already approved this proposal. Call get_setup for the setup they have now. To ' +
		'suggest another change, use a new requestId.',
	rejected:
		'The person has already rejected this proposal. To suggest a different change, use a new ' +
		'requestId.'
};

export const proposeChange = defineTool({
	name: 'propose_change',
	title: 'Propose a setup change',
	description:
		"Suggests a new setup for this person, to replace the one they train with. It's saved as a " +
		'proposal, and changes nothing until the person approves it in Ironaut. Send the whole setup, ' +
		'not only the parts that change. First call get_schema for the format, get_setup for the ' +
		'current setup and its revision, and search_exercises for exercise IDs. If anything is wrong ' +
		'the reply names each field to fix and nothing is saved, so fix them all and call this again. ' +
		'To see how a proposal would have changed recent targets, use preview_change.',
	requiredScopes: [READ, PROPOSE],
	annotations: ADDS_ONLY,
	input: z.strictObject({
		requestId,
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
		isRepeat,
		proposalId: z.number().describe('What preview_change takes as `proposalId`'),
		changes: z
			.array(z.string())
			.describe(
				'What the proposal changes in the setup it was made for, in plain English. The person sees ' +
					"the same list when they decide. It's empty if the two setups are the same."
			),
		nextStep: z.string().describe('What has to happen before the change takes effect')
	}),
	run(db, userId, { requestId, baseRevision, setup }) {
		const result = proposeSetup(db, userId, { requestId, baseRevision, setup });
		if ('outOfDate' in result) throw outOfDateRefusal(baseRevision, result.outOfDate);
		if ('errors' in result) throw invalidRefusal(result.errors);

		const { proposal, isNew } = result;
		return {
			isRepeat: !isNew,
			proposalId: proposal.id,
			changes: proposal.changes,
			nextStep: nextStepFor(proposal)
		};
	}
});

/** A repeated call can return a proposal that has been decided, or that the setup has left behind. */
function nextStepFor({ status, isOutOfDate }: Proposal) {
	return isOutOfDate ? NEXT_STEPS.outOfDate : NEXT_STEPS[status];
}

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
