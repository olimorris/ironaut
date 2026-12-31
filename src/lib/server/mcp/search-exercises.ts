import { z } from 'zod';
import { EQUIPMENT_TYPES, MUSCLES } from '../../exercises/index.ts';
import { searchUserExercises } from '../exercises/index.ts';
import { READ } from '../oauth/scopes.ts';
import { defineTool, READS_ONLY } from './define-tool.ts';

const MAX_RESULTS = 50;

export const searchExercises = defineTool({
	name: 'search_exercises',
	title: 'Search exercises',
	description:
		'Finds exercises and their IDs, by name, muscle or type of equipment. It covers the exercises ' +
		'built into Ironaut and the ones this person added. Setups, read_history and log_workout take ' +
		'the ID. Exercises that the person has hidden are left out.',
	requiredScopes: [READ],
	annotations: READS_ONLY,
	input: z.strictObject({
		query: z
			.string()
			.max(200)
			.describe(
				'One or more words, such as "row" or "dumbbell chest". A result has to match every word, ' +
					'in its name, muscles or equipment. The start of a word is enough. ' +
					`The muscles are ${MUSCLES.join(', ')}. The equipment types are ${EQUIPMENT_TYPES.join(', ')}.`
			)
	}),
	output: z.object({
		exercises: z
			.array(
				z.object({
					id: z.string().describe('What a setup, read_history and log_workout take as `exercise`'),
					name: z.string(),
					equipment: z.enum(EQUIPMENT_TYPES).describe('The type of equipment it uses'),
					mainMuscles: z.array(z.enum(MUSCLES)),
					secondaryMuscles: z.array(z.enum(MUSCLES)),
					isCustom: z
						.boolean()
						.describe('True if this person added it. False if it is built into Ironaut.')
				})
			)
			.describe(`The matches, up to ${MAX_RESULTS} of them`),
		totalMatches: z
			.number()
			.describe(
				'How many exercises match. If this is more than were returned, add a word to the query to see the others.'
			)
	}),
	run(db, userId, { query }) {
		const matches = searchUserExercises(db, userId, query);
		// Custom ones come last in the list, so a cut would always lose them first.
		const customFirst = matches.toSorted((a, b) => Number(b.isCustom) - Number(a.isCustom));
		const exercises = customFirst.slice(0, MAX_RESULTS).map((exercise) => ({
			id: exercise.id,
			name: exercise.name,
			equipment: exercise.equipment,
			mainMuscles: [...exercise.mainMuscles],
			secondaryMuscles: [...exercise.secondaryMuscles],
			isCustom: exercise.isCustom
		}));
		return { exercises, totalMatches: matches.length };
	}
});
