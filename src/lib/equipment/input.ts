// Checks what's sent to add or change equipment. A screen can use it before sending, too.

import { z } from 'zod';
import { EQUIPMENT_TYPES, type EquipmentType } from '../exercises';
import { countSteps, MAX_WEIGHT_COUNT, type Weights } from './weights';

export const MAX_NAME_LENGTH = 100;
/** Far more than any gym has, and low enough to catch a slip of the keys. */
export const MAX_WEIGHT_KG = 2000;

/** What's wrong with some input. `field` is a path such as `weights.stepKg`, or `body`. */
export interface InputProblem {
	field: string;
	message: string;
}

const nameMessage = `Enter a name of up to ${MAX_NAME_LENGTH} characters.`;
const name = z
	.string({ error: nameMessage })
	.trim()
	.min(1, { error: nameMessage })
	.max(MAX_NAME_LENGTH, { error: nameMessage });

const weightMessage = `Enter a weight from 0 to ${MAX_WEIGHT_KG} kg.`;
const weight = z
	.number({ error: weightMessage })
	.min(0, { error: weightMessage })
	.max(MAX_WEIGHT_KG, { error: weightMessage });

const stepMessage = `Enter a step above 0 and up to ${MAX_WEIGHT_KG} kg.`;
const range = z
	.strictObject({
		lowestKg: weight,
		highestKg: weight,
		stepKg: z
			.number({ error: stepMessage })
			.positive({ error: stepMessage })
			.max(MAX_WEIGHT_KG, { error: stepMessage })
	})
	.superRefine((value, context) => {
		if (value.highestKg < value.lowestKg) {
			context.addIssue({
				code: 'custom',
				path: ['highestKg'],
				message: "The highest weight can't be below the lowest."
			});
		} else if (countSteps(value) > MAX_WEIGHT_COUNT) {
			context.addIssue({
				code: 'custom',
				path: ['stepKg'],
				message: `Use a bigger step. There can be at most ${MAX_WEIGHT_COUNT} weights.`
			});
		}
	});

const listMessage = `List from 1 to ${MAX_WEIGHT_COUNT} weights.`;
const list = z.strictObject({
	listKg: z
		.array(weight, { error: listMessage })
		.min(1, { error: listMessage })
		.max(MAX_WEIGHT_COUNT, { error: listMessage })
		// Stored the way it's read: lightest first, with no weight twice.
		.transform((weights) => [...new Set(weights)].sort((a, b) => a - b))
});

// Not `z.union`, whose errors don't say which field is wrong.
const weights = z.unknown().transform((value, context): Weights => {
	const isList = typeof value === 'object' && value !== null && 'listKg' in value;
	const result = (isList ? list : range).safeParse(value);
	if (result.success) return result.data;
	for (const issue of result.error.issues) context.addIssue({ ...issue });
	return z.NEVER;
});

const newEquipment = z
	.strictObject({
		name,
		type: z.enum(EQUIPMENT_TYPES, { error: `Choose one of: ${EQUIPMENT_TYPES.join(', ')}.` }),
		weights,
		barKg: weight.optional()
	})
	.superRefine(({ type, barKg }, context) => {
		const problem = barProblem(type, barKg);
		if (problem) {
			context.addIssue({ code: 'custom', path: [problem.field], message: problem.message });
		}
	});

/** A piece keeps the type it was added with. Check `barKg` against that type with `barProblem`. */
const equipmentChange = z.strictObject({
	name: name.optional(),
	weights: weights.optional(),
	barKg: weight.optional()
});

/** What's wrong with giving a piece of this type a bar weight, if it's given one. */
export function barProblem(
	type: EquipmentType,
	barKg: number | undefined
): InputProblem | undefined {
	if (barKg === undefined || type === 'barbell') return undefined;
	return { field: 'barKg', message: 'Only a barbell has a bar weight.' };
}

export type NewEquipment = z.infer<typeof newEquipment>;
export type EquipmentChange = z.infer<typeof equipmentChange>;

export const readNewEquipment = (input: unknown) => read(newEquipment, input);
export const readEquipmentChange = (input: unknown) => read(equipmentChange, input);

function read<T>(schema: z.ZodType<T>, input: unknown): { value: T } | { problem: InputProblem } {
	const result = schema.safeParse(input);
	return result.success
		? { value: result.data }
		: { problem: describeProblem(result.error.issues[0]) };
}

function describeProblem(issue: z.core.$ZodIssue): InputProblem {
	const path = issue.path.map(String);
	if (issue.code === 'unrecognized_keys') {
		const field = [...path, issue.keys[0]].join('.');
		const message =
			field === 'type'
				? "The type can't be changed. Remove this equipment and add another."
				: `There's no field called ${field}.`;
		return { field, message };
	}
	if (path.length === 0) return { field: 'body', message: 'Send a JSON object.' };
	// A wrong item in a list is reported against the list.
	const field = path.filter((part) => !/^\d+$/.test(part)).join('.');
	const isMissingWeights = field.startsWith('weights') && path.length === 1;
	return {
		field,
		message: isMissingWeights ? 'Give lowestKg, highestKg and stepKg, or listKg.' : issue.message
	};
}
