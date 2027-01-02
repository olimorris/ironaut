// The only code that reads and writes the equipment table. Every function takes the person's ID and
// touches only their equipment.

import { and, asc, count, eq, isNull, sql } from 'drizzle-orm';
import {
	DEFAULT_BAR_KG,
	type Equipment,
	type EquipmentChange,
	type NewEquipment
} from '../../equipment/index.ts';
import { EQUIPMENT_TYPES } from '../../exercises/index.ts';
import type { Db } from '../db/index.ts';
import { equipment } from '../db/schema.ts';
import { STARTING_EQUIPMENT } from './starting.ts';

const columns = {
	id: equipment.id,
	name: equipment.name,
	type: equipment.type,
	weights: equipment.weights,
	barKg: equipment.barKg
};

type StoredPiece = Pick<typeof equipment.$inferSelect, keyof typeof columns>;

/** Fills in the default bar weight on a barbell, and leaves it off everything else. */
const toPiece = ({ barKg, ...piece }: StoredPiece): Equipment =>
	piece.type === 'barbell' ? { ...piece, barKg: barKg ?? DEFAULT_BAR_KG } : piece;

/** The person's piece with this ID, unless they've removed it. */
const theirs = (userId: number, id: string) =>
	and(eq(equipment.userId, userId), eq(equipment.id, id), isNull(equipment.removedAt));

/** The person's equipment, oldest first. Gives them their starting equipment if they lack it. */
export function listEquipment(db: Db, userId: number): Equipment[] {
	addStartingEquipment(db, userId);
	return db
		.select(columns)
		.from(equipment)
		.where(and(eq(equipment.userId, userId), isNull(equipment.removedAt)))
		.orderBy(asc(equipment.createdAt), sql`rowid`)
		.all()
		.map(toPiece);
}

/** Undefined if the person has no such piece, or has removed it. */
export function findEquipment(db: Db, userId: number, id: string): Equipment | undefined {
	const stored = db.select(columns).from(equipment).where(theirs(userId, id)).get();
	return stored && toPiece(stored);
}

/** Leaves out removed pieces. Doesn't add the starting equipment, unlike `listEquipment`. */
export const countEquipment = (db: Db, userId: number): number =>
	db
		.select({ count: count() })
		.from(equipment)
		.where(and(eq(equipment.userId, userId), isNull(equipment.removedAt)))
		.get()!.count;

export function addEquipment(db: Db, userId: number, piece: NewEquipment): Equipment {
	// First, or adding a barbell would stand in for the starting one.
	addStartingEquipment(db, userId);
	const stored = db
		.insert(equipment)
		.values({ ...piece, userId })
		.returning(columns)
		.get();
	return toPiece(stored);
}

/**
 * Returns the changed piece, or undefined if the person has no such piece. Only a barbell can be given
 * `barKg`, so check it with `barProblem` first.
 */
export function changeEquipment(
	db: Db,
	userId: number,
	id: string,
	change: EquipmentChange
): Equipment | undefined {
	// Drizzle refuses an update with nothing to set.
	const isEmpty = Object.values(change).every((value) => value === undefined);
	if (isEmpty) return findEquipment(db, userId, id);

	const stored = db
		.update(equipment)
		.set(change)
		.where(theirs(userId, id))
		.returning(columns)
		.get();
	return stored && toPiece(stored);
}

/**
 * Hides a piece. Its row stays until its owner clears their training data or their account goes,
 * because history refers to it by ID. Returns false if the person has no such piece.
 */
export function removeEquipment(db: Db, userId: number, id: string): boolean {
	const removed = db
		.update(equipment)
		.set({ removedAt: new Date() })
		.where(theirs(userId, id))
		.run();
	return removed.changes > 0;
}

/** The names of all the person's equipment by ID, including what they've removed, for history. */
export function equipmentNames(db: Db, userId: number): Map<string, string> {
	const pieces = db
		.select({ id: equipment.id, name: equipment.name })
		.from(equipment)
		.where(eq(equipment.userId, userId))
		.all();
	return new Map(pieces.map(({ id, name }) => [id, name]));
}

/**
 * Adds a piece for each type the person has never had. It runs when equipment is read, so it covers
 * accounts older than equipment and types added to the library later. Removed pieces count, so
 * removing one doesn't bring it back.
 */
function addStartingEquipment(db: Db, userId: number) {
	db.transaction(
		() => {
			const had = db
				.selectDistinct({ type: equipment.type })
				.from(equipment)
				.where(eq(equipment.userId, userId))
				.all()
				.map(({ type }) => type);
			const missing = EQUIPMENT_TYPES.filter((type) => !had.includes(type));
			if (missing.length === 0) return;
			db.insert(equipment)
				.values(missing.map((type) => ({ ...STARTING_EQUIPMENT[type], type, userId })))
				.run();
		},
		{ behavior: 'immediate' }
	);
}
