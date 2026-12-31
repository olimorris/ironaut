/**
 * Sets the server hasn't confirmed. They're in a database of their own, because nothing else has
 * them: the private data in `store.ts` is removed when someone signs out, and these never are. See the
 * ADR on opening Ironaut offline in docs/adr.
 *
 * `src/lib/workout/storage.ts` is the only code that calls these.
 */
import type { WorkoutSession, WorkoutSet } from '#lib/history/index.ts';
import { database, result } from './database.ts';

const transact = database('ironaut-unsent', 'sets', { keyPath: 'id' });

/** Holds all that's needed to send the set later, whatever else has been removed by then. */
export interface UnsentSet {
	/** The set's own ID. */
	id: string;
	/** The account that logged it. It can only be sent as theirs. */
	account: string;
	session: WorkoutSession;
	set: WorkoutSet;
	/** Set if it was undone, and then the server is told to remove it. */
	removal?: { id: string; editedAt: string };
}

/** Everyone's, in any order. */
export const readUnsentSets = () =>
	transact('readonly', (store): Promise<UnsentSet[]> => result(store.getAll()));

/** `isStillWanted` is asked in the same transaction. */
export const keepUnsentSet = (unsent: UnsentSet, isStillWanted: () => boolean) =>
	transact('readwrite', async (store) => {
		if (isStillWanted()) store.put(unsent);
	});

/**
 * Call this only once the server has said that it stored the set, or its removal. `isWhatWasSent` is
 * asked in the same transaction, because the set can have been undone while it was being sent.
 */
export const removeSentSet = (id: string, isWhatWasSent: (unsent: UnsentSet) => boolean) =>
	transact('readwrite', async (store) => {
		const unsent: UnsentSet | undefined = await result(store.get(id));
		if (unsent && isWhatWasSent(unsent)) store.delete(id);
	});
