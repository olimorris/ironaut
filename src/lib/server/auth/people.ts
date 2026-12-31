import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { clearAccountLimits, clearCodeLimits } from './limits.ts';

/** What the admin sees about a person. */
const personColumns = {
	id: users.id,
	username: users.username,
	createdAt: users.createdAt
};

/** Everyone with an account, oldest first. */
export const listPeople = (db: Db) =>
	db.select(personColumns).from(users).orderBy(asc(users.createdAt), asc(users.id)).all();

export const findPerson = (db: Db, id: number) =>
	db.select(personColumns).from(users).where(eq(users.id, id)).get();

/**
 * Deletes someone's account and all their data, or nothing if any of it fails.
 *
 * The foreign keys in `schema.ts` do most of it: rows with a `userId` go with the account.
 */
export function removePerson(db: Db, adminId: number, id: number): 'removed' | 'missing' | 'self' {
	if (id === adminId) return 'self';
	return db.transaction(
		() => {
			const user = db.select().from(users).where(eq(users.id, id)).get();
			if (!user) return 'missing';
			// Some of these are found through the person's devices, so they have to go first.
			clearAccountLimits(db, user);
			clearCodeLimits(db, id);
			db.delete(users).where(eq(users.id, id)).run();
			return 'removed';
		},
		{ behavior: 'immediate' }
	);
}
