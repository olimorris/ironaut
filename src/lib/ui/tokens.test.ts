import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const css = readFileSync('src/app.css', 'utf8');

const colours = new Map(
	[...css.matchAll(/--color-([\w-]+): light-dark\((#\w{6}), (#\w{6})\)/g)].map(
		([, name, light, dark]) => [name, { light, dark }]
	)
);

const components = readdirSync('src/lib/ui').filter((file) => file.endsWith('.svelte'));
const read = (file: string) => readFileSync(`src/lib/ui/${file}`, 'utf8');

test('the shared components have no colours of their own', () => {
	const own = components.filter((file) => {
		const styles = read(file).replace(/&#\w+;/g, '');
		return /#[\da-f]{3,8}\b|\b(rgba?|hsla?|oklch|color-mix)\(|: (white|black)\b/i.test(styles);
	});

	expect(own).toEqual([]);
});

test('no shared component draws a shadow or gradient', () => {
	// An inset line marks an invalid field, and a ring goes round the navigation's dot.
	const drawing = components.filter((file) =>
		/box-shadow: (?!inset |0 0 0 )|(text|drop)-shadow|gradient\(/.test(read(file))
	);

	expect(drawing).toEqual([]);
});

test('every token a component uses is defined', () => {
	const missing = components.flatMap((file) => {
		const styles = read(file);
		const used = [...styles.matchAll(/var\((--[\w-]+)[),]/g)].map(([, name]) => name);
		// A component can set a token of its own.
		return used.filter((name) => !css.includes(`${name}:`) && !styles.includes(`${name}:`));
	});

	expect(missing).toEqual([]);
});

test('every type role a component or screen uses is defined', () => {
	const files = readdirSync('src', { recursive: true, encoding: 'utf8' });
	const used = files
		.filter((file) => file.endsWith('.svelte'))
		.flatMap((file) => readFileSync(`src/${file}`, 'utf8').match(/(?<![\w-])type-[a-z-]+/g) ?? []);

	expect(used).toContain('type-screen-title');
	expect(used.filter((role) => !css.includes(`.${role} {`))).toEqual([]);
});

/** WCAG relative luminance. */
function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((at) => {
		const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
		return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Every text colour and background the components put together. */
const pairs = [
	['text', 'bg'],
	['quiet', 'bg'],
	['text', 'card'],
	['quiet', 'card'],
	['main', 'bg'],
	['main', 'card'],
	['danger', 'bg'],
	['danger', 'card'],
	// Segmented controls, the stepper, and buttons that aren't available.
	['text', 'track'],
	['quiet', 'track'],
	// Soft buttons.
	['main', 'tint'],
	['onaction', 'action'],
	['ontoast', 'toast'],
	['toastmain', 'toast'],
	['text', 'warn'],
	['text', 'hero'],
	['quiet', 'hero'],
	['main', 'hero'],
	// A completed set.
	['text', 'done'],
	['quiet', 'done'],
	['ondone', 'done'],
	['danger', 'done'],
	['text', 'note'],
	['onnote', 'note'],
	['onnote', 'card']
];

function contrast(one: string, other: string): number {
	const [lower, higher] = [luminance(one), luminance(other)].sort((a, b) => a - b);
	return (higher + 0.05) / (lower + 0.05);
}

describe.each(['light', 'dark'] as const)('%s theme', (theme) => {
	test.each(pairs)('%s text on %s has a contrast of at least 4.5:1', (text, background) => {
		expect(
			contrast(colours.get(text)![theme], colours.get(background)![theme])
		).toBeGreaterThanOrEqual(4.5);
	});
});

/** The plates that carry a number, and the least contrast the number needs. */
const numberedPlates = [
	['25', 4.5],
	['20', 4.5],
	['15', 4.5],
	// White on this green is 4.25:1. The colour is kept, so its number has to be large text (24px,
	// or 18.66px bold), where WCAG asks for 3:1.
	['10', 3],
	['5', 4.5]
] as const;

const plateColour = (name: string) => css.match(new RegExp(`--color-${name}: (#\\w{6});`))![1];

test.each(numberedPlates)(
	'the number on a %s kg plate has a contrast of at least %s:1',
	(kg, least) => {
		expect(
			contrast(plateColour(`onplate-${kg}`), plateColour(`plate-${kg}`))
		).toBeGreaterThanOrEqual(least);
	}
);

test("the browser's bars are the colour of the page", () => {
	const html = readFileSync('src/app.html', 'utf8');
	const bars = [...html.matchAll(/data-theme="(\w+)"\s+media="[^"]+"\s+content="(#\w+)"/g)];

	expect(Object.fromEntries(bars.map(([, theme, colour]) => [theme, colour]))).toEqual(
		colours.get('bg')
	);
});

test('the page shell and shared styles load nothing from another host', () => {
	const sources = [css, readFileSync('src/app.html', 'utf8'), ...components.map(read)];
	const elsewhere = /(src=|<link[^>]*href=|url\(|@import )["']?(https?:)?\/\//;

	expect(sources.filter((source) => elsewhere.test(source))).toEqual([]);
});
