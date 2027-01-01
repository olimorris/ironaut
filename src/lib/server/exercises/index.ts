// Every exercise a person can use: the built-in library and their own. Every function takes the
// person's user ID, and only reads and changes that person's custom exercises. Importing a setup,
// in `imported.ts`, also checks whether anyone else has an ID.

import { randomBytes } from 'node:crypto';
import { and, asc, count, eq } from 'drizzle-orm';
import { exercises, findExercise, matchesQuery, type Exercise } from '../../exercises/index.ts';
import type { Db } from '../db/index.ts';
import { customExercises } from '../db/schema.ts';
import { exerciseChangesSchema, newExerciseSchema, parseInput, type FieldError } from './input.ts';

export type { FieldError } from './input.ts';

export interface UsableExercise extends Exercise {
	readonly isCustom: boolean;
	/** Left out of search. Only a custom exercise can be hidden. */
	readonly isHidden: boolean;
}

/**
 * Built-in IDs never start with this, so a custom ID can't clash with one that's added later.
 * Stored setups and history hold custom IDs, so don't change it.
 */
export const CUSTOM_ID_PREFIX = 'custom-';

export const newCustomExerciseId = () => CUSTOM_ID_PREFIX + randomBytes(8).toString('hex');

const builtIn = (exercise: Exercise): UsableExercise => ({
	...exercise,
	isCustom: false,
	isHidden: false
});

const custom = (row: typeof customExercises.$inferSelect): UsableExercise => ({
	id: row.id,
	name: row.name,
	equipment: row.equipment,
	mainMuscles: row.mainMuscles,
	secondaryMuscles: row.secondaryMuscles,
	isCustom: true,
	isHidden: row.isHidden
});

/** Includes hidden exercises, because history and setups still use them. */
export function listUserExercises(db: Db, userId: number): UsableExercise[] {
	const rows = db
		.select()
		.from(customExercises)
		.where(eq(customExercises.userId, userId))
		.orderBy(asc(customExercises.name), asc(customExercises.id))
		.all();
	return [...exercises.map(builtIn), ...rows.map(custom)];
}

/** Includes hidden ones. */
export const countCustomExercises = (db: Db, userId: number): number =>
	db
		.select({ count: count() })
		.from(customExercises)
		.where(eq(customExercises.userId, userId))
		.get()!.count;

/** The IDs to give `validateSetup` for this person's setup. */
export function userExerciseIds(db: Db, userId: number): ReadonlySet<string> {
	return new Set(listUserExercises(db, userId).map((exercise) => exercise.id));
}

/** Leaves out hidden exercises. An empty query returns all the others. */
export function searchUserExercises(db: Db, userId: number, query: string): UsableExercise[] {
	return listUserExercises(db, userId).filter(
		(exercise) => !exercise.isHidden && matchesQuery(exercise, query)
	);
}

/**
 * Adds a custom exercise. If the person has already used the request ID, nothing is added or
 * changed: the exercise it added is returned, with `isNew` false.
 */
export function createCustomExercise(
	db: Db,
	userId: number,
	input: unknown
): { exercise: UsableExercise; isNew: boolean } | { errors: FieldError[] } {
	const parsed = parseInput(newExerciseSchema, input);
	if ('errors' in parsed) return parsed;

	const id = newCustomExerciseId();
	const added = db
		.insert(customExercises)
		.values({ ...parsed.value, id, userId })
		.onConflictDoNothing({ target: [customExercises.userId, customExercises.requestId] })
		.returning()
		.get();
	if (added) return { exercise: custom(added), isNew: true };

	const earlier = db
		.select()
		.from(customExercises)
		.where(
			and(eq(customExercises.userId, userId), eq(customExercises.requestId, parsed.value.requestId))
		)
		.get()!;
	return { exercise: custom(earlier), isNew: false };
}

/**
 * Renames, hides or unhides one of the person's custom exercises. `notFound` covers other people's
 * exercises too, so that nobody can tell they exist.
 */
export function updateCustomExercise(
	db: Db,
	userId: number,
	id: string,
	input: unknown
): { exercise: UsableExercise } | { errors: FieldError[] } | { notFound: true } {
	if (findExercise(id)) {
		return { errors: [{ path: 'id', message: "Built-in exercises can't be renamed or hidden" }] };
	}
	const parsed = parseInput(exerciseChangesSchema, input);
	if ('errors' in parsed) return parsed;

	const updated = db
		.update(customExercises)
		.set(parsed.value)
		.where(and(eq(customExercises.id, id), eq(customExercises.userId, userId)))
		.returning()
		.get();
	return updated ? { exercise: custom(updated) } : { notFound: true };
}
