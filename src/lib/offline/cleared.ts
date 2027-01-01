/**
 * What's gone from a device once its owner has deleted their workouts, here or anywhere else. The server
 * refuses the same things (`src/lib/server/history/from-device.ts`). See the ADR on clearing training data.
 *
 * `clearedAt` is when they last did, by the server's clock. It's undefined if they never have, or if this
 * device hasn't heard.
 */
import type { WorkoutSession } from '#lib/history/index.ts';
import type { UnsentSet } from './queue.ts';

/** Whether the server's answer has a real time for a clear. Anything else would make everything look old. */
export const isClearTime = (value: unknown): value is string =>
	typeof value === 'string' && !Number.isNaN(Date.parse(value));

export const isAfterClear = (time: string, clearedAt: string | undefined) =>
	clearedAt === undefined || Date.parse(time) > Date.parse(clearedAt);

/**
 * Whether a workout from before a clear can be on the server again after it. Only the Strong import and
 * `log_workout` add old workouts, and they give them version 8 UUIDs (`uuidFrom` on the server). Those
 * that devices make are version 4.
 */
const canBeAddedAgain = ({ id }: WorkoutSession) => id[14] === '8';

/** Whether a workout is gone for good, with all its sets, whenever those were done. */
export const isSessionCleared = (session: WorkoutSession, clearedAt: string | undefined) =>
	!isAfterClear(session.startedAt, clearedAt) && !canBeAddedAgain(session);

/** Whether a set, or a change to one, is gone. A change made since to a workout that's back isn't. */
export function isUnsentSetCleared(
	{ session, edit, removal }: Pick<UnsentSet, 'session' | 'edit' | 'removal'>,
	clearedAt: string | undefined
): boolean {
	if (isAfterClear(session.startedAt, clearedAt)) return false;
	const change = removal ?? edit;
	const isChangedSince = change !== undefined && isAfterClear(change.editedAt, clearedAt);
	return isSessionCleared(session, clearedAt) || !isChangedSince;
}

/**
 * As `isUnsentSetCleared`, for a set that the server has confirmed. `confirmedAt` is by the server's clock,
 * like the clear, so it's enough to tell whether the server still has the set.
 */
export const isConfirmedSetCleared = (
	{ confirmedAt }: { confirmedAt?: string },
	session: WorkoutSession | undefined,
	clearedAt: string | undefined
): boolean => {
	if (clearedAt === undefined) return false;
	if (session && isAfterClear(session.startedAt, clearedAt)) return false;
	return confirmedAt === undefined || !isAfterClear(confirmedAt, clearedAt);
};
