/**
 * A countdown is worked out from the time it started and the clock, never by counting ticks. A
 * locked phone or a background app stops ticks, and the time shown would fall behind.
 */

/**
 * When the running countdown started, or null when it's waiting for Start. Saving a set ends a
 * countdown that was started by hand before it.
 */
export function countdownStartedAt({
	startPressedAt,
	lastSetSavedAt,
	autoStart
}: {
	startPressedAt: number | undefined;
	lastSetSavedAt: number | null;
	autoStart: boolean;
}): number | null {
	if (startPressedAt !== undefined && startPressedAt >= (lastSetSavedAt ?? 0)) {
		return startPressedAt;
	}
	return autoStart ? lastSetSavedAt : null;
}

/** Whole seconds, rounded up, so 0 means the time is up. Never more than the countdown's length. */
export function secondsLeft(startedAt: number, lengthSeconds: number, now: number): number {
	const left = Math.ceil((startedAt - now) / 1000 + lengthSeconds);
	return Math.min(Math.max(left, 0), lengthSeconds);
}

/** Such as "2:05". */
export function formatCountdown(seconds: number): string {
	const minutes = Math.floor(seconds / 60);
	return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}
