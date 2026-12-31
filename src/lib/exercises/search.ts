import type { Exercise } from './exercise';
import { exercises } from './library';

/** Lowercase words, so that "Front delts", "front-delts" and "FRONT DELTS" all compare equal. */
function toWords(text: string): string[] {
	return text
		.toLowerCase()
		.split(/[\s-]+/)
		.filter((word) => word !== '');
}

function matches(exercise: Exercise, queryWords: string[]): boolean {
	const searchedTexts = [
		exercise.name,
		exercise.equipment,
		...exercise.mainMuscles,
		...exercise.secondaryMuscles
	];
	const exerciseWords = searchedTexts.flatMap(toWords);
	return queryWords.every((queryWord) =>
		exerciseWords.some((exerciseWord) => exerciseWord.startsWith(queryWord))
	);
}

/**
 * Finds exercises by name, muscle or equipment type, ignoring case. Every word of the query must
 * start a word in one of those, so "dumbbell chest" narrows the results and "row" skips "narrow".
 * An empty query returns the whole library.
 */
export function searchExercises(query: string): Exercise[] {
	const queryWords = toWords(query);
	return exercises.filter((exercise) => matches(exercise, queryWords));
}
