import type { MESSAGE_PLACEHOLDERS } from '../setup/schema';

// Runs in the browser and on the server. `cases.json` defines the behaviour for every client.

export type WeightUnit = 'kg' | 'lb';

export type MessageValues = { weightKg: number; aimReps: number; exercise: string };

const KG_PER_LB = 0.45359237;

/**
 * Fills in the placeholders in a `voice` message or a target's `wording`. Anything else in braces
 * is left as written.
 *
 * The result is plain text, with nothing escaped. Show it as text, never as HTML.
 */
export function fillMessage(message: string, values: MessageValues, unit: WeightUnit): string {
	const replacements: Record<(typeof MESSAGE_PLACEHOLDERS)[number], string> = {
		weight: formatWeight(values.weightKg, unit),
		aimReps: String(values.aimReps),
		exercise: values.exercise
	};
	// One pass with a function, so braces or `$` in an exercise name are kept as they are.
	return message.replace(/\{([^{}]*)\}/g, (placeholder, name: string) =>
		Object.hasOwn(replacements, name)
			? replacements[name as keyof typeof replacements]
			: placeholder
	);
}

/** A weight with its unit and at most two decimal places, such as "32.5 kg". */
function formatWeight(weightKg: number, unit: WeightUnit): string {
	const weight = unit === 'kg' ? weightKg : weightKg / KG_PER_LB;
	return `${Math.round(weight * 100) / 100} ${unit}`;
}
