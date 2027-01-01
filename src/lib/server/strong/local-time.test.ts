import { describe, expect, test } from 'vitest';
import { isTimeZone, utcReader } from './local-time.ts';

describe('utcReader', () => {
	test.each([
		['Europe/Oslo', '2026-11-28T12:18:00', '2026-11-28T11:18:00.000Z'],
		['Europe/Oslo', '2026-07-01T00:30:00', '2026-06-30T22:30:00.000Z'],
		['America/New_York', '2026-12-31T20:00:00', '2027-01-01T01:00:00.000Z'],
		['Asia/Kolkata', '2026-03-01T06:00:00', '2026-03-01T00:30:00.000Z'],
		['UTC', '2026-03-01T06:00:00', '2026-03-01T06:00:00.000Z'],
		// The clocks went from 02:00 to 03:00, so 02:30 was skipped.
		['Europe/Oslo', '2026-03-29T02:30:00', '2026-03-29T01:30:00.000Z'],
		// The clocks went back from 03:00 to 02:00, so 02:30 came twice.
		['Europe/Oslo', '2026-10-25T02:30:00', '2026-10-25T00:30:00.000Z']
	])('in %s, reads %s as %s', (timeZone, localTime, utc) => {
		expect(utcReader(timeZone)(localTime)).toBe(utc);
	});
});

test('knows a time zone by its name only', () => {
	expect(isTimeZone('Europe/Oslo')).toBe(true);
	for (const timeZone of ['', 'Oslo', 'Europe/Atlantis', '+01:00', '-0500']) {
		expect(isTimeZone(timeZone), timeZone).toBe(false);
	}
});
