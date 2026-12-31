import { z } from 'zod';
import { READ } from '../oauth/scopes.ts';
import { currentRevision, userExerciseNames } from '../setups/index.ts';
import { defineTool, READS_ONLY } from './define-tool.ts';

export const getSetup = defineTool({
	name: 'get_setup',
	title: 'Get the active setup',
	description:
		"Returns this person's active setup, which is the one they train with now, and its revision " +
		'number. It says what they train, how their targets progress and what their workout screen ' +
		'shows. get_schema explains the format. For what they have actually lifted, use read_history.',
	requiredScopes: [READ],
	annotations: READS_ONLY,
	input: z.strictObject({}),
	output: z.object({
		revision: z
			.number()
			.describe(
				'Which version of the setup this is. It goes up by 1 each time the setup changes. ' +
					'propose_change takes it as `baseRevision`.'
			),
		createdAt: z.string().describe('When this revision was saved, in UTC'),
		setup: z
			.record(z.string(), z.unknown())
			.describe('The whole setup, in the format that get_schema returns'),
		exerciseNames: z
			.record(z.string(), z.string())
			.describe('The name of each exercise in the setup, by its ID')
	}),
	run(db, userId) {
		const { revision, createdAt, setup } = currentRevision(db, userId);
		const knownNames = userExerciseNames(db, userId);
		const exerciseIds = Object.values(setup.programme.days).flatMap((day) =>
			day.exercises.map(({ exercise }) => exercise)
		);
		const exerciseNames = Object.fromEntries(
			exerciseIds.map((id) => [id, knownNames.get(id) ?? 'unknown'])
		);
		return { revision, createdAt: createdAt.toISOString(), setup, exerciseNames };
	}
});
