/**
 * Keys: fixed tokens a person makes for agents that can't sign in, such as Claude Code. Each opens
 * only `/mcp`, and the database has only its hash. They last until they're revoked.
 */
import { and, desc, eq } from 'drizzle-orm';
import { newToken, sha256 } from '../auth/tokens.ts';
import type { Db } from '../db/index.ts';
import { keys } from '../db/schema.ts';

// `scripts/reset-password.ts` runs this with plain Node, so nothing it imports can use `$app`.

const MINUTE = 60 * 1000;

/** Marks a key as Ironaut's, for people and for tools that look for leaked secrets. */
const KEY_PREFIX = 'ironaut_';

const ANY_KEY = new RegExp(`${KEY_PREFIX}[\\w-]+`, 'g');

export const MAX_KEY_NAME_LENGTH = 50;

export type Key = typeof keys.$inferSelect;

/** What's wrong with a key's name, or undefined if it will do. */
export function keyNameProblem(name: string): string | undefined {
	if (!name) return 'Enter a name.';
	if (name.length > MAX_KEY_NAME_LENGTH) return `Use at most ${MAX_KEY_NAME_LENGTH} characters.`;
	if (/\p{Cc}/u.test(name)) return 'Use only letters, numbers and symbols.';
}

/**
 * Makes a key. It checks nothing, so ask the person for proof first. Show them `token` straight
 * away, because it isn't stored.
 */
export function createKey(db: Db, values: Pick<Key, 'userId' | 'name' | 'scope'>) {
	const token = KEY_PREFIX + newToken();
	const { id } = db
		.insert(keys)
		.values({ ...values, tokenHash: sha256(token) })
		.returning()
		.get();
	return { id, token };
}

/** A person's keys, newest first, without their hashes. */
export const listKeys = (db: Db, userId: number) =>
	db
		.select({
			id: keys.id,
			name: keys.name,
			scope: keys.scope,
			createdAt: keys.createdAt,
			lastUsedAt: keys.lastUsedAt
		})
		.from(keys)
		.where(eq(keys.userId, userId))
		.orderBy(desc(keys.createdAt))
		.all();

/** Revokes one of a person's own keys. False if they have no such key. */
export function revokeOwnKey(db: Db, userId: number, id: string): boolean {
	const ownKey = and(eq(keys.id, id), eq(keys.userId, userId));
	return db.delete(keys).where(ownKey).run().changes === 1;
}

/** Revokes every key a person has. */
export function revokeAllKeys(db: Db, userId: number) {
	db.delete(keys).where(eq(keys.userId, userId)).run();
}

/** Whether a token has a key's form. It may still be made up or revoked. */
export const looksLikeKey = (token: string) => token.startsWith(KEY_PREFIX);

/** The key with this token, or undefined if there isn't one. Counts as using it. */
export function openWithKey(db: Db, token: string): Key | undefined {
	const hasToken = eq(keys.tokenHash, sha256(token));
	const key = db.select().from(keys).where(hasToken).get();
	if (!key) return;

	// One write a minute is enough to say when it was used, and saves one on every request.
	const lastUsedAt = key.lastUsedAt?.getTime() ?? 0;
	if (Date.now() - lastUsedAt >= MINUTE) {
		db.update(keys).set({ lastUsedAt: new Date() }).where(eq(keys.id, key.id)).run();
	}
	return key;
}

/** Takes keys out of text that could end up in the log. */
export const withoutKeys = (text: string) => text.replace(ANY_KEY, '[key]');
