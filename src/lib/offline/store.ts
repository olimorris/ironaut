/**
 * Private data that signing out removes. It belongs to one account at a time. Unsent sets have to
 * outlive signing out, so those are in `queue.ts`. See the ADR on opening Ironaut offline in docs/adr.
 *
 * The service worker decides whose device it is, and `src/lib/workout/storage.ts` reads and writes the
 * data. Each function is one transaction, so a write for one account can't land after a change to
 * another.
 */
import { announceDeviceChange } from './changes.ts';
import { database, result } from './database.ts';
import { NOBODY } from './format.ts';

const transact = database('ironaut-private', 'private');
const OWNER_KEY = 'owner';

/** Whose private data is on this device. */
export interface Owner {
	account: string | null;
	/** Goes up at each change of owner, which also removes the data. */
	changes: number;
	/** Set when the owner may have signed out, until a reply says who's signed in. */
	isHidden: boolean;
	/** Goes up each time the data is hidden. */
	timesHidden: number;
}

export const nobody: Owner = { account: null, changes: 0, isHidden: false, timesHidden: 0 };

export const readOwner = () => transact('readonly', ownerIn);

/**
 * Takes in whose reply just arrived. The owner's own reply shows their data again if it was hidden,
 * and anyone else's removes it. `before` is `readOwner()` from before the request was sent. Returns the
 * owner as they are now.
 *
 * A reply can arrive after someone has signed out or in, and still name whoever it was before. So if
 * the owner has changed or been hidden since the request was sent, it proves nothing, and the data is
 * hidden until a newer reply.
 */
export const updateOwner = (account: string, before: Owner): Promise<Owner> =>
	changeOwner((current) => {
		const named = account === NOBODY ? null : account;
		const isStale =
			current.changes !== before.changes || current.timesHidden !== before.timesHidden;
		if (named === current.account) {
			return isStale || !current.isHidden ? current : { ...current, isHidden: false };
		}
		if (isStale) return hidden(current);
		return { ...current, account: named, changes: current.changes + 1, isHidden: false };
	});

/** Keeps the private data, but shows it to nobody until a reply names its owner. */
export const hidePrivateData = (): Promise<Owner> => changeOwner(hidden);

/**
 * Changes the private data, unless the owner has changed since `expected`. Says whether it did. If
 * `write` returns a promise, it can only wait for the store.
 */
export const writePrivateData = (expected: Owner, write: (store: IDBObjectStore) => unknown) =>
	transact('readwrite', async (store) => {
		const { account, changes } = await ownerIn(store);
		if (account !== expected.account || changes !== expected.changes) return false;
		await write(store);
		return true;
	});

/** The owner, and all their private data by its key. */
export const readPrivateData = () =>
	transact('readonly', async (store) => {
		const entries = await readEntries(store);
		const owner = (entries.get(OWNER_KEY) as Owner | undefined) ?? nobody;
		entries.delete(OWNER_KEY);
		return { owner, entries };
	});

/** Everything in the store by its key, for use in a `writePrivateData`. */
export async function readEntries(store: IDBObjectStore): Promise<Map<string, unknown>> {
	const [keys, values] = await Promise.all([result(store.getAllKeys()), result(store.getAll())]);
	return new Map(keys.map((key, index) => [String(key), values[index] as unknown]));
}

/** One entry of this account's private data. Undefined if the device isn't theirs. */
export const readPrivateEntry = (account: string, key: string): Promise<unknown> =>
	transact('readonly', async (store) => {
		const owner = await ownerIn(store);
		return owner.account === account ? result(store.get(key)) : undefined;
	});

/** `change` returns the same object if there's nothing to change. */
async function changeOwner(change: (current: Owner) => Owner): Promise<Owner> {
	const { current, next } = await transact('readwrite', async (store) => {
		const current = await ownerIn(store);
		const next = change(current);
		if (next.changes !== current.changes) store.clear();
		if (next !== current) store.put(next, OWNER_KEY);
		return { current, next };
	});
	if (next !== current) announceDeviceChange();
	return next;
}

/** Nobody has nothing to hide. */
const hidden = (current: Owner): Owner =>
	current.account === null
		? current
		: { ...current, isHidden: true, timesHidden: current.timesHidden + 1 };

const ownerIn = async (store: IDBObjectStore): Promise<Owner> =>
	(await result(store.get(OWNER_KEY))) ?? nobody;
