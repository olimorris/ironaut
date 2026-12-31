import type { Exercise } from '../../exercises/index.ts';

// The same matching as `searchExercises` in `src/lib/exercises/search.ts`, which only searches the
// built-in library. A test checks that the two agree.

/** Lowercase words, so that "Front delts", "front-delts" and "FRONT DELTS" all compare equal. */
function toWords(text: string): string[] {
	return text
		.toLowerCase()
		.split(/[\s-]+/)
		.filter((word) => word !== '');
}

/** Whether every word of the query starts a word of the name, equipment or a muscle. */
export function matchesQuery(exercise: Exercise, query: string): boolean {
	const searchedTexts = [
		exercise.name,
		exercise.equipment,
		...exercise.mainMuscles,
		...exercise.secondaryMuscles
	];
	const exerciseWords = searchedTexts.flatMap(toWords);
	return toWords(query).every((queryWord) =>
		exerciseWords.some((exerciseWord) => exerciseWord.startsWith(queryWord))
	);
}
