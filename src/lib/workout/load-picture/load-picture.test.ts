import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import { platesPerSide, type PlatesPerSide } from '#lib/equipment/plates.ts';
import type { WeightUnit } from '#lib/weight.ts';
import LoadPicture from './LoadPicture.svelte';
import { plateLook, type PictureSize } from './plate-looks.ts';

const css = readFileSync('src/app.css', 'utf8');
const component = readFileSync('src/lib/workout/load-picture/LoadPicture.svelte', 'utf8');
const looks = readFileSync('src/lib/workout/load-picture/plate-looks.ts', 'utf8');

const LB_45_IN_KG = 45 * 0.45359237;

/** What was drawn, without the comments Svelte leaves in it. */
function draw(
	load: PlatesPerSide,
	{
		size = 'large',
		unit = 'kg',
		weightKg = 100
	}: { size?: PictureSize; unit?: WeightUnit; weightKg?: number } = {}
) {
	const { body } = render(LoadPicture, {
		props: { weightKg, unit, size, platesPerSide: load }
	});
	const html = body.replace(/<!--.*?-->/gs, '');
	// Each plate's HTML runs up to the next plate, or to the end of the bar.
	const plates = [...html.matchAll(/<span class="plate[^>]*>(.*?)(?=<span class="(plate|bar))/gs)];
	return {
		html,
		colours: [...html.matchAll(/background: var\((--color-[\w-]+)\)/g)].map(([, token]) => token),
		numbers: plates.map(([, inside]) => inside.replace(/<[^>]*>/g, '').trim()),
		words: html.match(/<p[^>]*>(.*?)<\/p>/s)![1].trim()
	};
}

const loaded = (...platesPerSideKg: number[]) => ({ platesPerSideKg });

describe.each(['large', 'small'] as const)('the %s picture', (size) => {
	test('draws each plate, from the collar outwards, in its colour', () => {
		const { html, colours } = draw(loaded(25, 15), { size });

		expect(colours).toEqual(['--color-plate-25', '--color-plate-15']);
		expect(html.indexOf('class="collar')).toBeLessThan(html.indexOf('--color-plate-25'));
	});

	test('draws a plate that is used twice both times', () => {
		expect(draw(loaded(20, 20), { size }).colours).toEqual([
			'--color-plate-20',
			'--color-plate-20'
		]);
	});

	test.each([
		[[25, 15], '25 + 15 each side'],
		[[20, 20, 1.25], '20 + 20 + 1.25 each side'],
		[[], 'Empty bar']
	])('captions %j as "%s"', (platesKg, caption) => {
		expect(draw(loaded(...platesKg), { size }).words).toBe(caption);
	});

	test('draws the bar with no plates on it when it is empty', () => {
		const { html, colours } = draw(loaded(), { size });

		expect(html).toContain('class="collar');
		expect(colours).toEqual([]);
	});

	test('draws no barbell when the plates cannot make the weight, and says so', () => {
		const load = platesPerSide({ weightKg: 101, barKg: 20, platesKg: [25, 15] });

		const { html, words } = draw(load, { size, weightKg: 101 });

		expect(words).toBe("Your plates can't make 101 kg");
		expect(html).not.toMatch(/class="(barbell|bar|collar|plate)\b/);
		expect(html).not.toContain('aria-hidden');
	});

	test('hides the picture from screen readers, but not the caption', () => {
		const { html } = draw(loaded(25), { size });

		expect(html).toMatch(/<div class="barbell[^"]*" aria-hidden="true">/);
		expect(html.match(/aria-hidden/g)).toHaveLength(1);
		expect(html).toMatch(/<\/div>\s*<p class="caption[^"]*">25 each side<\/p>/);
	});
});

test('the large picture numbers the plates of 5 kg and over', () => {
	const { numbers } = draw(loaded(25, 20, 15, 10, 5, 2.5, 1.25));

	expect(numbers).toEqual(['25', '20', '15', '10', '5', '', '']);
});

test('the small picture has no numbers', () => {
	expect(draw(loaded(25, 10, 5), { size: 'small' }).numbers).toEqual(['', '', '']);
});

test("plates and weights are in the person's unit, without its name on the plates", () => {
	const inPounds = draw(loaded(LB_45_IN_KG), { unit: 'lb' });

	expect(inPounds.numbers).toEqual(['45']);
	expect(inPounds.words).toBe('45 each side');
	expect(draw({ cannotBeMade: true }, { unit: 'lb', weightKg: LB_45_IN_KG }).words).toBe(
		"Your plates can't make 45 lb"
	);
});

test.each([
	// A 45 lb plate is nearest to 20 kg, and a 0.5 kg plate to 1.25 kg.
	[LB_45_IN_KG, 20, '--color-onplate-5'],
	[0.5, 1.25, null],
	// Halfway between 10 and 15 kg.
	[12.5, 15, '--color-onplate-5']
])('draws a %d kg plate in steel, sized as %d kg', (kg, nearestKg, numberToken) => {
	const look = plateLook(kg, 'large');
	const nearest = plateLook(nearestKg, 'large');

	expect(look.colourToken).toBe('--color-steel');
	expect(look.numberToken).toBe(numberToken);
	expect([look.widthPx, look.heightPx]).toEqual([nearest.widthPx, nearest.heightPx]);
});

test('the colours are all tokens from app.css', () => {
	const tokens = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5].flatMap((kg) => {
		const { colourToken, numberToken } = plateLook(kg, 'large');
		return numberToken ? [colourToken, numberToken] : [colourToken];
	});

	expect(tokens.filter((token) => !css.includes(`${token}: `))).toEqual([]);
	expect(component + looks).not.toMatch(/#[\da-f]{3,8}\b|\b(rgba?|hsla?|oklch|color-mix)\(/i);
});
