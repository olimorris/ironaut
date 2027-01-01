const HOUR_MS = 60 * 60 * 1000;

/** Whether this is a time zone such as "Europe/Oslo". A fixed offset such as "+01:00" isn't one. */
export function isTimeZone(timeZone: string): boolean {
	if (/^[+-]/.test(timeZone)) return false;
	try {
		new Intl.DateTimeFormat('en-US', { timeZone });
		return true;
	} catch {
		return false;
	}
}

/**
 * Turns a local time such as "2026-11-28T12:18:00" into UTC, in the form `toISOString` gives. A time
 * that the clocks showed twice counts as the first, and one that they skipped is moved on by as much
 * as they jumped.
 */
export function utcReader(timeZone: string): (localTime: string) => string {
	const format = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
		second: 'numeric'
	});

	/** How far the zone's clocks are ahead of UTC at a moment. */
	function offsetAt(moment: number): number {
		const parts = Object.fromEntries(
			format.formatToParts(moment).map(({ type, value }) => [type, Number(value)])
		);
		const { year, month, day, hour, minute, second } = parts;
		return Date.UTC(year, month - 1, day, hour, minute, second) - moment;
	}

	return (localTime) => {
		const asUtc = Date.parse(`${localTime}Z`);
		// No zone changes its clocks twice within two days, so these are the only offsets it can be.
		const before = offsetAt(asUtc - 24 * HOUR_MS);
		const after = offsetAt(asUtc + 24 * HOUR_MS);
		const moments = [asUtc - before, asUtc - after]
			.filter((moment) => offsetAt(moment) === asUtc - moment)
			.sort((a, b) => a - b);
		return new Date(moments[0] ?? asUtc - before).toISOString();
	};
}
