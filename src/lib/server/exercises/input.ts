import { z } from 'zod';
import { EQUIPMENT_TYPES, MUSCLES } from '../../exercises/index.ts';
import type { SetupError } from '../../setup/setup-error.ts';
import { describeIssue, toSetupErrors } from '../../setup/structure.ts';

// What people and agents send to add or change an exercise.

/** A mistake in what was sent, with the name of the field to fix. */
export type FieldError = SetupError;

const name = z
	.string()
	.trim()
	.min(1)
	.max(100, { error: 'Use at most 100 characters' })
	.regex(/^\P{Cc}*$/u, { error: 'Use only letters, numbers and symbols' });

const muscles = z.array(z.enum(MUSCLES));

export const newExerciseSchema = z
	.strictObject({
		requestId: z.string().min(1).max(100, { error: 'Use at most 100 characters' }),
		name,
		equipment: z.enum(EQUIPMENT_TYPES),
		mainMuscles: muscles.min(1),
		secondaryMuscles: muscles.default([])
	})
	.superRefine(({ mainMuscles, secondaryMuscles }, context) => {
		const listed = new Set<string>();
		for (const [field, list] of Object.entries({ mainMuscles, secondaryMuscles })) {
			list.forEach((muscle, index) => {
				if (listed.has(muscle)) {
					context.addIssue({ code: 'custom', path: [field, index], message: 'Listed twice' });
				}
				listed.add(muscle);
			});
		}
	});

export const exerciseChangesSchema = z
	.strictObject({ name: name.optional(), isHidden: z.boolean().optional() })
	.refine((changes) => changes.name !== undefined || changes.isHidden !== undefined, {
		error: 'Send `name`, `isHidden` or both'
	});

export const searchSchema = z.strictObject({ q: z.string().default('') });

export function parseInput<T>(
	schema: z.ZodType<T>,
	input: unknown
): { value: T } | { errors: FieldError[] } {
	const parsed = schema.safeParse(input, { error: describeIssue });
	if (parsed.success) return { value: parsed.data };
	return { errors: toSetupErrors(parsed.error.issues) };
}
