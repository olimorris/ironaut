import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { DEFAULT_BAR_KG, DEFAULT_PLATES_KG, weightsOf } from '../../equipment/index.ts';
import { EQUIPMENT_TYPES } from '../../exercises/index.ts';
import type { Db } from '../db/index.ts';
import { equipment, users } from '../db/schema.ts';
import { createTestDb } from '../db/testing.ts';
import {
	addEquipment,
	changeEquipment,
	equipmentNames,
	listEquipment,
	removeEquipment
} from './index.ts';
import { readPlates, savePlates } from './plates.ts';

let db: Db;
let ann: number;
let ben: number;

function addPerson(username: string) {
	return db
		.insert(users)
		.values({ username, usernameKey: username, role: 'member', passwordHash: 'made-up' })
		.returning()
		.get().id;
}

beforeEach(() => {
	db = createTestDb();
	ann = addPerson('ann');
	ben = addPerson('ben');
});

const types = (userId: number) => listEquipment(db, userId).map(({ type }) => type);
const bar = { name: 'Short bar', type: 'barbell', weights: { listKg: [10, 20] } } as const;

test('a person starts with one piece of every type, each with weights', () => {
	expect(types(ann)).toEqual(EQUIPMENT_TYPES);
	expect(types(ann)).toEqual(EQUIPMENT_TYPES);
	for (const piece of listEquipment(db, ann)) {
		expect(weightsOf(piece).length).toBeGreaterThan(1);
	}
});

test('adding before ever listing still gives the starting equipment', () => {
	addEquipment(db, ann, bar);

	expect(types(ann)).toEqual([...EQUIPMENT_TYPES, 'barbell']);
});

test('a type the person has never had is added', () => {
	listEquipment(db, ann);
	db.delete(equipment).where(eq(equipment.type, 'cable')).run();

	expect(types(ann)).toContain('cable');
});

test('a removed piece is hidden, keeps its name and does not come back', () => {
	for (const { id } of listEquipment(db, ann)) expect(removeEquipment(db, ann, id)).toBe(true);
	const { id } = addEquipment(db, ann, bar);

	expect(removeEquipment(db, ann, id)).toBe(true);
	expect(removeEquipment(db, ann, id)).toBe(false);
	expect(changeEquipment(db, ann, id, { name: 'Back' })).toBeUndefined();
	expect(listEquipment(db, ann)).toEqual([]);
	expect(equipmentNames(db, ann).get(id)).toBe('Short bar');
});

test('nobody can see, change or remove another person’s equipment', () => {
	const piece = addEquipment(db, ann, bar);

	expect(listEquipment(db, ben).map(({ id }) => id)).not.toContain(piece.id);
	expect(changeEquipment(db, ben, piece.id, { name: 'Mine' })).toBeUndefined();
	expect(changeEquipment(db, ben, piece.id, {})).toBeUndefined();
	expect(removeEquipment(db, ben, piece.id)).toBe(false);
	expect(equipmentNames(db, ben).has(piece.id)).toBe(false);
	expect(listEquipment(db, ann)).toContainEqual(piece);
});

test('only barbells have a bar weight, and it is the default until one is entered', () => {
	for (const piece of listEquipment(db, ann)) {
		expect(piece.barKg).toBe(piece.type === 'barbell' ? DEFAULT_BAR_KG : undefined);
	}
	const stored = db.select({ barKg: equipment.barKg }).from(equipment).all();
	expect(stored.every(({ barKg }) => barKg === null)).toBe(true);

	const { id } = addEquipment(db, ann, { ...bar, barKg: 10 });
	expect(changeEquipment(db, ann, id, { name: 'Curl bar' })?.barKg).toBe(10);
	expect(changeEquipment(db, ann, id, { barKg: 7.5 })?.barKg).toBe(7.5);
	expect(listEquipment(db, ann).at(-1)?.barKg).toBe(7.5);
});

test("plates are the defaults until they're saved, and only for that person", () => {
	expect(readPlates(db, ann)).toEqual(DEFAULT_PLATES_KG);
	savePlates(db, ann, [5, 20, 5]);

	expect(readPlates(db, ann)).toEqual([20, 5]);
	expect(readPlates(db, ben)).toEqual(DEFAULT_PLATES_KG);
});

describe('changing', () => {
	test('changes only what is given', () => {
		const piece = addEquipment(db, ann, bar);

		expect(changeEquipment(db, ann, piece.id, { name: 'Curl bar' })).toEqual({
			...piece,
			name: 'Curl bar'
		});
		expect(changeEquipment(db, ann, piece.id, {})).toEqual({ ...piece, name: 'Curl bar' });
	});
});

test('deleting a person deletes their equipment', () => {
	listEquipment(db, ann);
	listEquipment(db, ben);

	db.delete(users).where(eq(users.id, ann)).run();

	const owners = db.selectDistinct({ userId: equipment.userId }).from(equipment).all();
	expect(owners).toEqual([{ userId: ben }]);
});
