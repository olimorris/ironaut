import type { Exercise } from './exercise';
import { exercises } from './library';

/** Lowercase words, so that "Front delts", "front-delts" and "FRONT DELTS" all compare equal. */
function toWords(text: string): string[] {
	return text
		.toLowerCase()
		.split(/[\s-]+/)
		.filter((word) => word !== '');
}

/** The words of a text, plus each hyphenated word written as one: "Push-Up" also gives "pushup". */
function toSearchableWords(text: string): string[] {
	const joinedWords = text
		.split(/\s+/)
		.filter((word) => word.includes('-'))
		.map((word) => word.replaceAll('-', ''));
	return [...toWords(text), ...toWords(joinedWords.join(' '))];
}

/** Whether every word of the query starts a word of the name, equipment or a muscle. */
export function matchesQuery(exercise: Exercise, query: string): boolean {
	const searchedTexts = [
		exercise.name,
		exercise.equipment,
		...exercise.mainMuscles,
		...exercise.secondaryMuscles
	];
	const exerciseWords = searchedTexts.flatMap(toSearchableWords);
	return toWords(query).every((queryWord) =>
		exerciseWords.some((exerciseWord) => exerciseWord.startsWith(queryWord))
	);
}

/**
 * Finds exercises by name, muscle or equipment type, ignoring case. Every word of the query must
 * start a word in one of those, so "dumbbell chest" narrows the results and "row" skips "narrow".
 * An empty query returns the whole library.
 */
export function searchExercises(query: string): Exercise[] {
	return exercises.filter((exercise) => matchesQuery(exercise, query));
}
