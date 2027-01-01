/**
 * Changes to sets that the server hasn't confirmed. They're in a database of their own, because nothing
 * else has them: the private data in `store.ts` is removed when someone signs out, and these aren't. They
 * only go unsent if their owner undoes or discards them, or deletes their workouts.
 * See the ADR on sending waiting sets in docs/adr.
 *
 * `src/lib/workout/storage.ts` changes these, and `send.ts` also reads them.
 */
import type { WorkoutSession, WorkoutSet } from '#lib/history/index.ts';
import { database, result } from './database.ts';

const transact = database('ironaut-unsent', 'sets', { keyPath: 'id' });

/** A change to a set that the server may already have. The ID stays the same however often it's sent. */
export interface SetChange {
	id: string;
	/** When the person made it, not when it's sent. The latest one wins (docs/adr/0017). */
	editedAt: string;
}

export interface SetRemoval extends SetChange {
	/** Set if its session has more sets, which this device may not know about. */
	leavesOtherSets?: boolean;
}

/**
 * Holds all that's needed to send the set later, whatever else has been removed by then. With neither
 * `edit` nor `removal`, the set itself is still to be sent.
 */
export interface UnsentSet {
	/** The set's own ID. */
	id: string;
	/** The account that logged it. It can only be sent as theirs. */
	account: string;
	session: WorkoutSession;
	/** As it should be now, with every change made. */
	set: WorkoutSet;
	edit?: SetChange;
	removal?: SetRemoval;
	/**
	 * Set just before the first send, because the answer can be lost. The server ignores a second send
	 * of the same set, so from then on every change has to be sent as an edit or a removal.
	 */
	mayBeOnServer?: boolean;
	/** The server's reason for refusing it. It's only sent again if the person asks. */
	refusal?: string;
}

/** Tells apart the versions of one set, to see whether it was changed while it was being sent. */
export const changeIdOf = ({ set, edit, removal }: Pick<UnsentSet, 'set' | 'edit' | 'removal'>) =>
	(removal ?? edit ?? set).id;

/**
 * What waits once `made` is added to what already does. Undefined if nothing has to be sent, because
 * the set was removed before the server could have had it.
 */
export function withChange(waiting: UnsentSet | undefined, made: UnsentSet): UnsentSet | undefined {
	const change = made.removal ?? made.edit;
	if (!change) return waiting ?? made;
	// It isn't waiting, so the server has it, or this can't tell.
	if (!waiting) return { ...made, mayBeOnServer: true };

	const earlierChange = waiting.removal ?? waiting.edit;
	if (earlierChange && earlierChange.editedAt >= change.editedAt) return waiting;
	if (waiting.mayBeOnServer) return { ...made, mayBeOnServer: true };
	if (made.removal) return undefined;
	const { id, account, session, set } = made;
	return { id, account, session, set };
}

/** Everyone's, in any order. */
export const readUnsentSets = () =>
	transact('readonly', (store): Promise<UnsentSet[]> => result(store.getAll()));

/**
 * Adds a new set, or a change to one. `isStillWanted` is asked in the same transaction. Returns what's
 * waiting for that set now.
 */
export const keepUnsentSet = (made: UnsentSet, isStillWanted: () => boolean) =>
	changeWaiting(made.id, (waiting) => (isStillWanted() ? withChange(waiting, made) : waiting));

/**
 * Call this just before sending a set. Returns what to send, which can have changed since it was read.
 * Undefined if there's nothing to send any more.
 */
export async function startSending(id: string): Promise<UnsentSet | undefined> {
	const waiting = await changeWaiting(id, (waiting) =>
		waiting && !waiting.refusal ? { ...waiting, mayBeOnServer: true } : waiting
	);
	return waiting?.refusal ? undefined : waiting;
}

/** Call this only once the server has said that it stored what was sent. */
export const removeSentSet = (id: string, sentChangeId: string) =>
	changeWaiting(id, (waiting) =>
		waiting && changeIdOf(waiting) === sentChangeId ? undefined : waiting
	);

/** The server refused what was sent. A new set that was refused can't be on the server. */
export const withRefusal = (waiting: UnsentSet, refusal: string): UnsentSet => ({
	...waiting,
	refusal,
	mayBeOnServer: Boolean(waiting.edit ?? waiting.removal)
});

export const markRefused = (id: string, sentChangeId: string, refusal: string) =>
	changeWaiting(id, (waiting) =>
		waiting && changeIdOf(waiting) === sentChangeId ? withRefusal(waiting, refusal) : waiting
	);

/** Lets a refused change be sent again. */
export const clearRefusal = (id: string) =>
	changeWaiting(id, (waiting) => waiting && { ...waiting, refusal: undefined });

/** Drops a refused change for good. */
export const discardRefused = (id: string) =>
	changeWaiting(id, (waiting) => (waiting?.refusal ? undefined : waiting));

/** Drops everything that `isGone` is true of, refused or not, because its owner deleted it. */
export const removeClearedSets = (isGone: (unsent: UnsentSet) => boolean) =>
	transact('readwrite', async (store) => {
		const waiting: UnsentSet[] = await result(store.getAll());
		for (const unsent of waiting) if (isGone(unsent)) store.delete(unsent.id);
	});

/** Changes what's waiting for one set, in one transaction. Undefined means nothing is. */
const changeWaiting = (
	id: string,
	work: (waiting: UnsentSet | undefined) => UnsentSet | undefined
) =>
	transact('readwrite', async (store) => {
		const before: UnsentSet | undefined = await result(store.get(id));
		const after = work(before);
		if (after && after !== before) store.put(after);
		if (before && !after) store.delete(id);
		return after;
	});
