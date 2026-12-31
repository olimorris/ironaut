import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { exercises, searchExercises } from '../../exercises/index.ts';
import { validateSetup } from '../../setup/index.ts';
import { defaultSetup } from '../../setup/built-in/default.ts';
import { addAccount } from '../auth/testing.ts';
import type { Db } from '../db/index.ts';
import { customExercises, users } from '../db/schema.ts';
import { createTestDb } from '../db/testing.ts';
import {
	createCustomExercise,
	CUSTOM_ID_PREFIX,
	listUserExercises,
	searchUserExercises,
	updateCustomExercise,
	userExerciseIds
} from './index.ts';
import { matchesQuery } from './search.ts';

const input = {
	requestId: 'request-1',
	name: 'Zercher Carry',
	equipment: 'barbell',
	mainMuscles: ['abs'],
	secondaryMuscles: ['biceps']
};

let db: Db;
let ann: number;
let bob: number;

beforeEach(async () => {
	db = createTestDb();
	ann = (await addAccount(db, 'Ann')).id;
	bob = (await addAccount(db, 'Bob')).id;
});

function add(userId = ann, changes: object = {}) {
	const result = createCustomExercise(db, userId, { ...input, ...changes });
	if ('errors' in result) throw new Error(JSON.stringify(result.errors));
	return result;
}

const found = (userId: number, query: string) =>
	searchUserExercises(db, userId, query).map(({ id }) => id);

test('no built-in ID starts with the prefix of custom IDs', () => {
	expect(exercises.filter(({ id }) => id.startsWith(CUSTOM_ID_PREFIX))).toEqual([]);
});

test.each(['', 'bench', 'front delts', 'Cable', 'dumbbell bench press', 'ell', 'low-to-high'])(
	'matches built-in exercises as the library does for "%s"',
	(query) => {
		expect(exercises.filter((exercise) => matchesQuery(exercise, query))).toEqual(
			searchExercises(query)
		);
	}
);

test('a custom exercise has the fields of a built-in one', () => {
	const { exercise } = add();

	expect(exercise).toEqual({
		id: expect.stringMatching(/^custom-[0-9a-f]{16}$/),
		name: 'Zercher Carry',
		equipment: 'barbell',
		mainMuscles: ['abs'],
		secondaryMuscles: ['biceps'],
		isCustom: true,
		isHidden: false
	});
	expect(listUserExercises(db, ann)).toHaveLength(exercises.length + 1);
	expect(found(ann, 'zercher')).toEqual([exercise.id]);
});

test("nobody can see or change someone else's", () => {
	const { id } = add().exercise;

	expect(listUserExercises(db, bob)).toHaveLength(exercises.length);
	expect(found(bob, 'zercher')).toEqual([]);
	expect(userExerciseIds(db, bob).has(id)).toBe(false);
	expect(updateCustomExercise(db, bob, id, { name: 'Mine' })).toEqual({ notFound: true });
	expect(found(ann, 'zercher')).toEqual([id]);
});

test('deleting an account deletes its exercises and nobody else’s', () => {
	add(ann);
	const bobs = add(bob).exercise;

	db.delete(users).where(eq(users.id, ann)).run();

	expect(db.select({ id: customExercises.id }).from(customExercises).all()).toEqual([
		{ id: bobs.id }
	]);
});

test('renaming keeps the ID', () => {
	const { id } = add().exercise;

	const result = updateCustomExercise(db, ann, id, { name: ' Zercher Walk ' });

	expect(result).toMatchObject({ exercise: { id, name: 'Zercher Walk' } });
	expect(found(ann, 'walk')).toContain(id);
});

test('a hidden exercise leaves search but stays usable', () => {
	const { id } = add().exercise;

	updateCustomExercise(db, ann, id, { isHidden: true });

	expect(found(ann, 'zercher')).toEqual([]);
	expect(listUserExercises(db, ann)).toContainEqual(
		expect.objectContaining({ id, isHidden: true })
	);
	const setup = structuredClone(defaultSetup);
	Object.values(setup.programme.days)[0].exercises[0].exercise = id;
	expect(validateSetup(setup, userExerciseIds(db, ann))).toMatchObject({ ok: true });

	updateCustomExercise(db, ann, id, { isHidden: false });
	expect(found(ann, 'zercher')).toEqual([id]);
});

test('a repeated request ID adds nothing and changes nothing', () => {
	const first = add();

	const repeat = add(ann, { name: 'Something Else' });

	expect(repeat).toEqual({ exercise: first.exercise, isNew: false });
	expect(db.select().from(customExercises).all()).toHaveLength(1);
});

test('two people can use the same request ID', () => {
	expect(add(ann).isNew).toBe(true);
	expect(add(bob).isNew).toBe(true);
});

describe('bad input', () => {
	test.each([
		['requestId', { requestId: undefined }],
		['name', { name: '   ' }],
		['name', { name: 'x'.repeat(101) }],
		['equipment', { equipment: 'kettlebell' }],
		['mainMuscles', { mainMuscles: [] }],
		['mainMuscles[0]', { mainMuscles: ['neck'] }],
		['secondaryMuscles[0]', { secondaryMuscles: ['abs'] }],
		['id', { id: 'deadlift' }]
	])('names %s', (path, changes) => {
		const result = createCustomExercise(db, ann, { ...input, ...changes });

		expect(result).toMatchObject({ errors: [{ path }] });
		expect(db.select().from(customExercises).all()).toEqual([]);
	});

	test('names `id` when changing a built-in exercise', () => {
		expect(updateCustomExercise(db, ann, 'deadlift', { isHidden: true })).toMatchObject({
			errors: [{ path: 'id' }]
		});
	});

	test('refuses a change that changes nothing', () => {
		expect(updateCustomExercise(db, ann, add().exercise.id, {})).toMatchObject({
			errors: [{ message: 'Send `name`, `isHidden` or both' }]
		});
	});
});
