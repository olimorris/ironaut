// The custom exercises that come with an imported setup. They're stored with its proposal, and only
// added when the person approves it. An exercise the person already has is reused, and one whose ID
// is taken gets a new ID. Nothing here changes an existing exercise.

import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { SetupExport } from '../../setup/export.ts';
import type { Db } from '../db/index.ts';
import { customExercises } from '../db/schema.ts';
import { newCustomExerciseId } from './index.ts';

export type ImportedExercise = SetupExport['exercises'][number];

/**
 * Who has an ID: nobody, the person themselves with the same exercise, or something else. That last
 * one is another exercise of theirs or anyone's exercise, because IDs are unique across accounts.
 */
function idState(db: Db, userId: number, imported: ImportedExercise): 'free' | 'same' | 'taken' {
	const existing = db
		.select()
		.from(customExercises)
		.where(eq(customExercises.id, imported.id))
		.get();
	if (!existing) return 'free';

	const isSame =
		existing.userId === userId &&
		existing.name === imported.name &&
		existing.equipment === imported.equipment &&
		hasSameMuscles(existing.mainMuscles, imported.mainMuscles) &&
		hasSameMuscles(existing.secondaryMuscles, imported.secondaryMuscles);
	return isSame ? 'same' : 'taken';
}

/** The order muscles are listed in means nothing. */
const hasSameMuscles = (first: readonly string[], second: readonly string[]) =>
	first.length === second.length && first.every((muscle) => second.includes(muscle));

/** The ones that approving would add: all those the person doesn't already have. */
export function importedExercisesToAdd(
	db: Db,
	userId: number,
	imported: readonly ImportedExercise[]
): ImportedExercise[] {
	return imported.filter((exercise) => idState(db, userId, exercise) !== 'same');
}

/**
 * Gives a new ID to each exercise whose ID is taken. `newIds` is keyed by old ID, for changing the
 * setup's references to match.
 */
export function replaceTakenIds(
	db: Db,
	userId: number,
	imported: readonly ImportedExercise[]
): { exercises: ImportedExercise[]; newIds: Map<string, string> } {
	const newIds = new Map<string, string>();
	const exercises = imported.map((exercise) => {
		if (idState(db, userId, exercise) !== 'taken') return exercise;

		const id = newCustomExerciseId();
		newIds.set(exercise.id, id);
		return { ...exercise, id };
	});
	return { exercises, newIds };
}

/**
 * Adds the ones the person doesn't have. Their IDs must not be taken, so call `replaceTakenIds`
 * first, in the same transaction.
 */
export function addImportedExercises(
	db: Db,
	userId: number,
	imported: readonly ImportedExercise[]
): void {
	for (const exercise of importedExercisesToAdd(db, userId, imported)) {
		db.insert(customExercises)
			.values({ ...exercise, userId, requestId: randomUUID() })
			.run();
	}
}
