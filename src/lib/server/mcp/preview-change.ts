import { z } from 'zod';
import { READ } from '../oauth/scopes.ts';
import { replayProposal } from '../preview/index.ts';
import { defineTool, READS_ONLY, Refused } from './define-tool.ts';

export const previewChange = defineTool({
	name: 'preview_change',
	title: 'Preview a proposed change',
	description:
		"Replays one of this person's proposals over their last 10 workouts, and returns each target " +
		'that it would have set differently from the setup they train with now. Use it after ' +
		"propose_change, to check a change to exercises or progression rules. It doesn't cover changes " +
		'to the workout screen, warm-ups or the wording of messages. It changes nothing and approves ' +
		'nothing. All weights are in kg.',
	requiredScopes: [READ],
	annotations: READS_ONLY,
	input: z.strictObject({
		proposalId: z.int().min(1).describe('The `proposalId` that propose_change returned')
	}),
	output: z.object({
		outcome: z
			.enum(['targetsDiffer', 'sameTargets', 'nothingCompared', 'noHistory', 'setupUnreadable'])
			.describe(
				'How the replay turned out. `nothingCompared` means there are workouts, but no target ' +
					'could be worked out from them. `setupUnreadable` means one of the setups is in an old ' +
					"format that this Ironaut can't read."
			),
		summary: z.string().describe('The outcome as a sentence'),
		sessionCount: z.number().describe('How many workouts were replayed, 10 at most'),
		differences: z
			.array(z.string())
			.describe('A sentence for each target that would have been different, oldest workout first'),
		newExercises: z
			.array(z.string())
			.describe('A sentence for each exercise that had no earlier sets to work out a target from'),
		notCompared: z
			.array(z.string())
			.describe("A sentence for each exercise that couldn't be compared, with the reason")
	}),
	run(db, userId, { proposalId }) {
		// In kg even if the person uses lb, as in every other tool.
		const replay = replayProposal(db, userId, proposalId, 'kg');
		if (!replay) {
			throw new Refused(
				`proposalId: This person has no proposal ${proposalId}. Use the proposalId that ` +
					'propose_change returned.'
			);
		}
		const { outcome, summary, sessionCount, differences, newExercises, notCompared } = replay;
		return {
			outcome,
			summary,
			sessionCount,
			differences: sentencesOf(differences),
			newExercises: sentencesOf(newExercises),
			notCompared: sentencesOf(notCompared)
		};
	}
});

const sentencesOf = (items: readonly { sentence: string }[]) =>
	items.map(({ sentence }) => sentence);
