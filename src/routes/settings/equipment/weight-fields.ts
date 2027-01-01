// Turns what's typed in the equipment form into weights in kg, and back. The page uses it to show
// the weights before saving, and the server uses it to save the same ones.

import {
	MAX_WEIGHT_KG,
	readNewEquipment,
	weightsOf,
	type InputProblem,
	type NewEquipment,
	type Weights
} from '#lib/equipment/index.ts';
import { parseNumber } from '#lib/ui/number.ts';
import { fieldNumber, formatConverted, formatKg, toKg, type WeightUnit } from '#lib/weight.ts';

export type Kind = 'range' | 'list';

/** The weight fields of the form, as typed. */
export interface WeightFields {
	kind: Kind;
	lowest: string;
	highest: string;
	step: string;
	list: string;
}

export type FieldName = 'name' | 'type' | 'lowest' | 'highest' | 'step' | 'list';
export type Problems = Partial<Record<FieldName, string>>;

/** The form's field for each path the shared checks report a problem with. */
const FIELD_OF_PATH: Record<string, FieldName> = {
	name: 'name',
	type: 'type',
	'weights.lowestKg': 'lowest',
	'weights.highestKg': 'highest',
	'weights.stepKg': 'step',
	'weights.listKg': 'list'
};

/** What the form starts with: a piece's weights in the person's unit, or nothing for a new one. */
export function fieldsFor(weights: Weights | undefined, unit: WeightUnit): WeightFields {
	const empty: WeightFields = { kind: 'range', lowest: '', highest: '', step: '', list: '' };
	if (!weights) return empty;
	const shown = (weightKg: number) => String(fieldNumber(weightKg, unit));
	if ('listKg' in weights) {
		return { ...empty, kind: 'list', list: weights.listKg.map(shown).join(', ') };
	}
	return {
		...empty,
		lowest: shown(weights.lowestKg),
		highest: shown(weights.highestKg),
		step: shown(weights.stepKg)
	};
}

/**
 * Checks the whole form and returns what to save, or what's wrong with each field. `saved` is the
 * weights the piece has now. A number that's still as the form showed it keeps its saved kg,
 * because converting the rounded number back would change it (docs/adr/0018).
 */
export function readForm(
	{ name, type, ...fields }: WeightFields & { name: string; type: string },
	unit: WeightUnit,
	saved?: Weights
): { value: NewEquipment; problems?: undefined } | { value?: undefined; problems: Problems } {
	const { weights, problems } = readWeights(fields, unit, saved);
	// The shared check reports one problem at a time, so the name, type and weights are each checked
	// with stand-ins for the others. A wrong name mustn't hide a missing type.
	const stand = { name: 'Equipment', type: 'barbell', weights: { listKg: [0] } };
	const named = readNewEquipment({ ...stand, name });
	const typed = readNewEquipment({ ...stand, type });
	const loads = readNewEquipment({ ...stand, weights: weights ?? stand.weights });

	for (const checked of [named, typed, loads]) {
		if ('problem' in checked) addProblem(problems, checked.problem);
	}
	if (
		'value' in named &&
		'value' in typed &&
		'value' in loads &&
		weights &&
		Object.keys(problems).length === 0
	) {
		const value = { name: named.value.name, type: typed.value.type, weights: loads.value.weights };
		return { value };
	}
	return { problems };
}

function addProblem(problems: Problems, { field, message }: InputProblem) {
	const name = FIELD_OF_PATH[field] ?? 'name';
	problems[name] ??= message;
}

function readWeights(
	fields: WeightFields,
	unit: WeightUnit,
	saved: Weights | undefined
): { weights?: Weights; problems: Problems } {
	const problems: Problems = {};
	const savedRange = saved && 'stepKg' in saved ? saved : undefined;
	const savedList = saved && 'listKg' in saved ? saved.listKg : [];
	// Rounded down, so that the limit the message gives is one that's accepted.
	const most = formatConverted(Math.floor(fieldNumber(MAX_WEIGHT_KG, unit)), unit);

	/** The kg for one typed number, or undefined if it isn't a weight. */
	function kgOf(text: string, savedKg: readonly number[]) {
		const typed = parseNumber(text);
		if (typed === null || Number.isNaN(typed)) return undefined;
		const unchanged = savedKg.find((weightKg) => fieldNumber(weightKg, unit) === typed);
		const weightKg = unchanged ?? toKg(typed, unit);
		return weightKg <= MAX_WEIGHT_KG ? weightKg : undefined;
	}

	if (fields.kind === 'list') {
		// A comma with no space after it could be a decimal point or a gap between two weights.
		const entries = fields.list.split(/[\s;]+|,(?=\s|$)/).filter(Boolean);
		const unclear = entries.find((entry) => entry.includes(','));
		const listKg = entries.map((entry) => kgOf(entry, savedList));
		const wrong = entries.find((_, i) => listKg[i] === undefined);

		if (entries.length === 0) {
			problems.list = 'Enter at least one weight.';
		} else if (unclear) {
			problems.list = `"${unclear}" isn't clear. Put a space after each comma, and use a full stop for decimals.`;
		} else if (wrong) {
			problems.list = `"${wrong}" isn't a weight from 0 to ${most}.`;
		} else {
			return { weights: { listKg: listKg as number[] }, problems };
		}
		return { problems };
	}

	const lowestKg = kgOf(fields.lowest, savedRange ? [savedRange.lowestKg] : []);
	const highestKg = kgOf(fields.highest, savedRange ? [savedRange.highestKg] : []);
	const stepKg = kgOf(fields.step, savedRange ? [savedRange.stepKg] : []);

	if (lowestKg === undefined) problems.lowest = `Enter a lowest weight from 0 to ${most}.`;
	if (highestKg === undefined) problems.highest = `Enter a highest weight from 0 to ${most}.`;
	if (!stepKg) problems.step = `Enter a step above 0 and up to ${most}.`;

	if (lowestKg === undefined || highestKg === undefined || !stepKg) return { problems };
	return { weights: { lowestKg, highestKg, stepKg }, problems };
}

/** Every weight the equipment gives, such as "20, 22.5, 25 kg". */
export function describeEvery(weights: Weights, unit: WeightUnit) {
	const all = weightsOf({ weights }).map((weightKg) => fieldNumber(weightKg, unit));
	return `${all.join(', ')} ${unit}`;
}

/** A short line about a piece's weights, for the list. */
export function summarise(weights: Weights, unit: WeightUnit) {
	if ('listKg' in weights) return describeEvery(weights, unit);
	const { lowestKg, highestKg, stepKg } = weights;
	return `${fieldNumber(lowestKg, unit)} to ${formatKg(highestKg, unit)} in ${formatKg(stepKg, unit)} steps`;
}

/** Says so when a range stops short of its highest weight, and is otherwise undefined. */
export function shortfall(weights: Weights, unit: WeightUnit) {
	if ('listKg' in weights) return undefined;
	const highest = formatKg(weights.highestKg, unit);
	const last = formatKg(weightsOf({ weights }).at(-1)!, unit);
	if (last === highest) return undefined;
	return `The steps don't land on ${highest}, so the heaviest is ${last}.`;
}
