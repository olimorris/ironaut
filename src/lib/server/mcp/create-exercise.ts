import { z } from 'zod';
import { EQUIPMENT_TYPES, MUSCLES } from '../../exercises/index.ts';
import { createCustomExercise } from '../exercises/index.ts';
import { PROPOSE, READ } from '../oauth/scopes.ts';
import { ADDS_ONLY, defineTool, refusedFields } from './define-tool.ts';
import { isRepeat, requestId } from './repeats.ts';

const muscles = z.array(z.enum(MUSCLES));

export const createExercise = defineTool({
	name: 'create_exercise',
	title: 'Create an exercise',
	description:
		"Adds an exercise that Ironaut doesn't have to this person's own exercises, and returns its " +
		'ID. Look for it with search_exercises first, under its other names too, because the history ' +
		'of two copies is kept apart. It does not put the exercise in their setup. You cannot change ' +
		'or remove it afterwards. The person can rename or hide it in Ironaut.',
	requiredScopes: [READ, PROPOSE],
	annotations: ADDS_ONLY,
	input: z.strictObject({
		requestId,
		name: z.string().describe('What the person calls it, in up to 100 characters'),
		equipment: z.enum(EQUIPMENT_TYPES).describe('The type of equipment it uses'),
		mainMuscles: muscles.describe('The muscles it trains most. Give at least one.'),
		secondaryMuscles: muscles
			.default([])
			.describe('Other muscles it trains. Leave out any that are in mainMuscles.')
	}),
	output: z.object({
		isRepeat,
		id: z.string().describe('What log_workout, read_history and a setup take as `exercise`'),
		name: z.string().describe('Its name now, which the person may have changed since it was added')
	}),
	run(db, userId, input) {
		const created = createCustomExercise(db, userId, input);
		if ('errors' in created) throw refusedFields(created.errors);
		const { id, name } = created.exercise;
		return { isRepeat: !created.isNew, id, name };
	}
});
