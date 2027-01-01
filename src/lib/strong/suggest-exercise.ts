import {
	EQUIPMENT_TYPES,
	exercises as libraryExercises,
	type EquipmentType,
	type Exercise
} from '#lib/exercises/index.ts';

/** Strong names whose words differ from the library's name for the same movement. */
const LIBRARY_IDS_BY_STRONG_NAME: Record<string, string> = {
	'chest fly (dumbbell)': 'dumbbell-fly',
	'triceps pushdown (cable - straight bar)': 'triceps-pushdown',
	// The library's only cable triceps extension. Strong lists the pushdown separately.
	'triceps extension (cable)': 'cable-overhead-triceps-extension'
};

/**
 * The exercise that a Strong name most likely means, from the person's own and the built-in library.
 * Returns nothing when the equipment or variation differs, or when two fit equally well.
 */
export function suggestExercise(
	strongName: string,
	ownExercises: readonly Exercise[]
): Exercise | undefined {
	// By ID, because the person's list may include the built-in exercises too.
	const candidates = [
		...new Map(
			[...libraryExercises, ...ownExercises].map((exercise) => [exercise.id, exercise])
		).values()
	];
	const name = normaliseName(strongName);

	const sameName = candidates.filter((exercise) => normaliseName(exercise.name) === name);
	if (sameName.length > 0) return onlyOne(sameName);

	const sameWords = candidates.filter((exercise) => hasSameWords(strongName, exercise));
	if (sameWords.length > 0) return onlyOne(sameWords);

	const aliasId = LIBRARY_IDS_BY_STRONG_NAME[name];
	return libraryExercises.find((exercise) => exercise.id === aliasId);
}

const onlyOne = (matches: Exercise[]) => (matches.length === 1 ? matches[0] : undefined);

const normaliseName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

const toWords = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * Whether the names have the same words in any order, with the same equipment. The equipment may be
 * in brackets, as Strong writes it, in the name, or only on the exercise.
 */
function hasSameWords(strongName: string, exercise: Exercise): boolean {
	const bracketed = toWords((strongName.match(/\([^)]*\)/g) ?? []).join(' '));
	const equipment = bracketed.find((word): word is EquipmentType =>
		(EQUIPMENT_TYPES as readonly string[]).includes(word)
	);
	if (equipment && equipment !== exercise.equipment) return false;

	// The equipment has been compared, so whether either name spells it out doesn't matter.
	const comparable = (name: string) =>
		toWords(name)
			.filter((word) => word !== (equipment ?? ''))
			.sort()
			.join(' ');
	return comparable(strongName) === comparable(exercise.name);
}
