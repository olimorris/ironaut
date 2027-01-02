import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { colourTokens, namedStyle, sizeTokens, type ColourName } from './named-styles.ts';

const css = readFileSync('src/app.css', 'utf8');

const themeColours = new Map(
	[...css.matchAll(/(--color-[\w-]+): light-dark\((#\w{6}), (#\w{6})\)/g)].map(
		([, token, light, dark]) => [token, { light, dark }]
	)
);

/** A size token in px, following a token that's set to another. */
function pixels(token: string): number {
	const value = css.match(new RegExp(`${token}: ([^;]+);`))![1];
	const alias = value.match(/^var\((--[\w-]+)\)$/);
	return alias ? pixels(alias[1]) : parseFloat(value) * 16;
}

/** WCAG relative luminance. */
function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((at) => {
		const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
		return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(token: string, background: string, theme: 'light' | 'dark'): number {
	const [darker, lighter] = [token, background]
		.map((name) => luminance(themeColours.get(name)![theme]))
		.sort((a, b) => a - b);
	return (lighter + 0.05) / (darker + 0.05);
}

const colourNames = Object.keys(colourTokens) as ColourName[];

describe.each(['light', 'dark'] as const)('in the %s theme', (theme) => {
	test.each(colourNames)('text in the %s colour has at least 4.5:1', (name) => {
		const { surface, strip, text, quiet, icon, button, fill, onfill } = colourTokens[name];

		for (const behind of [surface, strip]) {
			expect(contrast(text, behind, theme)).toBeGreaterThanOrEqual(4.5);
			expect(contrast(quiet, behind, theme)).toBeGreaterThanOrEqual(4.5);
		}
		// "Change weight" is on the surface, Start on the strip, and minus and plus on the button.
		for (const behind of [surface, strip, button]) {
			expect(contrast(icon, behind, theme)).toBeGreaterThanOrEqual(4.5);
		}
		expect(contrast(onfill, fill, theme)).toBeGreaterThanOrEqual(4.5);
	});

	test.each(colourNames)('edges in the %s colour have at least 3:1', (name) => {
		const { surface, strip, filledge } = colourTokens[name];

		// The line under a number that can't be used.
		expect(contrast('--color-danger', strip, theme)).toBeGreaterThanOrEqual(3);
		// The done button's edge is seen against its section.
		expect(contrast(filledge, surface, theme)).toBeGreaterThanOrEqual(3);
	});

	test('the caption under the load picture has at least 4.5:1', () => {
		expect(contrast('--color-text', '--color-hero', theme)).toBeGreaterThanOrEqual(4.5);
		expect(contrast('--color-quiet', '--color-hero', theme)).toBeGreaterThanOrEqual(4.5);
	});
});

test('each colour looks different from the others', () => {
	const looks = Object.values(colourTokens).map(({ surface }) => surface);

	expect(new Set(looks).size).toBe(looks.length);
});

test('every token a size or colour uses is in app.css', () => {
	const tokens = [...Object.values(sizeTokens), ...Object.values(colourTokens)].flatMap((roles) =>
		Object.values(roles)
	);

	expect(tokens.filter((token) => !css.includes(`${token}: `))).toEqual([]);
});

test('controls are at least 44px at every size, and grow with it', () => {
	const heights = [sizeTokens.small, sizeTokens.medium, sizeTokens.large].map(({ control }) =>
		pixels(control)
	);

	expect(heights[0]).toBeGreaterThanOrEqual(44);
	expect(heights).toEqual(heights.toSorted((a, b) => a - b));
	expect(heights).toEqual([44, 56, 60]);
});

test('an omitted size is medium, and an omitted colour is the default', () => {
	expect(namedStyle({})).toBe(namedStyle({ size: 'medium', colour: 'default' }));
});
