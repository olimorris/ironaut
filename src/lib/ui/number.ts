/** Numbers as they're typed and nudged in a field. */

/** A value as it's put in a field to be edited. Empty when there's none. */
export const editable = (value: number | null) =>
	value === null ? '' : value.toLocaleString('en-GB', { maximumFractionDigits: 2 });

/**
 * The number typed in a field: null when it's blank, and NaN when it isn't a number of zero or
 * more. A comma followed by exactly three digits separates thousands, so 1,000 is a thousand. Any
 * other single comma is a decimal point, for number pads that have no full stop: 82,5 is 82.5.
 */
export function parseNumber(text: string): number | null {
	const typed = text.trim();
	if (!typed) return null;
	const grouped = /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(typed);
	if (!grouped && /,\d{3}(?!\d)/.test(typed)) return NaN;
	const plain = grouped ? typed.replaceAll(',', '') : typed.replace(',', '.');
	if (!/^\d*(\.\d*)?$/.test(plain) || !/\d/.test(plain)) return NaN;
	const value = Number(plain);
	return Number.isFinite(value) ? value : NaN;
}

/** Drops what computers get wrong in the last places: 78.4 / 0.1 isn't quite 784. */
const exact = (value: number) => Number(value.toFixed(6));

/** The next number down in steps. It never reaches zero. */
export function less(value: number, step: number) {
	const down = exact((Math.ceil(exact(value / step)) - 1) * step);
	return down > 0 ? down : value;
}

export const more = (value: number, step: number) =>
	exact((Math.floor(exact(value / step)) + 1) * step);
