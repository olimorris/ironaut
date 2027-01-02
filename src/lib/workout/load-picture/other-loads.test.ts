import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import { weightsOf } from '#lib/equipment/index.ts';
import { toKg, type WeightUnit } from '#lib/weight.ts';
import LoadPicture from './LoadPicture.svelte';

/** What was drawn, without the comments Svelte leaves in it. */
function draw(
	equipment: string | undefined,
	weightKg: number,
	{ weightsKg, unit = 'kg' }: { weightsKg?: number[]; unit?: WeightUnit } = {}
) {
	const { body } = render(LoadPicture, {
		props: { equipment, weightKg, weightsKg, unit, size: 'large' }
	});
	const html = body.replace(/<!--.*?-->/gs, '');
	// Each plate's HTML runs up to the next plate.
	const plates = html.split('<span class="stack-plate').slice(1);
	return {
		html,
		heads: [...html.matchAll(/<span class="head[^"]*">(.*?)<\/span>/g)].map(([, text]) => text),
		lifted: plates.map((plate) => plate.split('"')[0].includes('lifted')),
		pinned: plates.flatMap((plate, index) => (plate.includes('class="pin') ? [index] : [])),
		words: html.match(/<p[^>]*>(.*?)<\/p>/s)![1].trim()
	};
}

const pictures = /class="(barbell|dumbbell|stack|stack-plate|pin)\b/;

describe('a dumbbell', () => {
	test('has its weight on both heads, and says it is in each hand', () => {
		const { heads, words } = draw('dumbbell', 26);

		expect(heads).toEqual(['26', '26']);
		expect(words).toBe('26 kg in each hand');
	});

	test("is in the person's unit", () => {
		const { heads, words } = draw('dumbbell', toKg(55, 'lb'), { unit: 'lb' });

		expect(heads).toEqual(['55', '55']);
		expect(words).toBe('55 lb in each hand');
	});
});

describe.each(['machine', 'cable'])('a %s stack', (equipment) => {
	test.each([
		[
			'an even range in 7 kg steps',
			weightsOf({ weights: { lowestKg: 7, highestKg: 210, stepKg: 7 } }),
			30
		],
		['an uneven list', [2.5, 5, 12, 13.5, 40], 5]
	])('has one plate for each weight of %s', (_, weightsKg, count) => {
		expect(draw(equipment, weightsKg[0], { weightsKg }).lifted).toHaveLength(count);
	});

	test.each([
		[2.5, 0],
		[13.5, 3],
		[40, 4]
	])('is filled from the top down to %d kg, with the pin there', (weightKg, index) => {
		const weightsKg = [2.5, 5, 12, 13.5, 40];

		const { lifted, pinned, words } = draw(equipment, weightKg, { weightsKg });

		expect(lifted).toEqual(weightsKg.map((_, plate) => plate <= index));
		expect(pinned).toEqual([index]);
		expect(words).toBe(`Pin at ${weightKg} kg`);
	});

	test('is not drawn for a weight it cannot be set to, and says so', () => {
		const { html, words } = draw(equipment, 77, { weightsKg: [70, 75, 80] });

		expect(words).toBe("This stack can't be set to 77 kg");
		expect(html).not.toMatch(pictures);
		expect(html).not.toContain('aria-hidden');
	});

	test.each([[[]], [undefined]])('with weights %j shows only the weight', (weightsKg) => {
		const { html, words } = draw(equipment, 75, { weightsKg });

		expect(words).toBe('75 kg');
		expect(html).not.toMatch(pictures);
	});
});

test('a stack in lb finds its plate and is captioned in lb', () => {
	const weightsKg = [15, 30, 45, 60].map((lb) => toKg(lb, 'lb'));

	// A tiny fraction off, as sums in unrounded kg can be.
	const { pinned, words } = draw('cable', toKg(45, 'lb') + 1e-9, { weightsKg, unit: 'lb' });

	expect(pinned).toEqual([2]);
	expect(words).toBe('Pin at 45 lb');
});

test.each([
	['bodyweight', 'Bodyweight'],
	['kettlebell', '75 kg'],
	[undefined, '75 kg'],
	// Nothing says which plates are on it.
	['barbell', '75 kg']
])('%s equipment has no picture, and is captioned "%s"', (equipment, caption) => {
	const { html, words } = draw(equipment, 75, { weightsKg: [75] });

	expect(words).toBe(caption);
	expect(html).not.toMatch(pictures);
});

test.each([
	['dumbbell', 'dumbbell'],
	['cable', 'stack']
])('a %s picture is hidden from screen readers, but not its caption', (equipment, picture) => {
	const { html } = draw(equipment, 75, { weightsKg: [75] });

	expect(html).toMatch(new RegExp(`<div class="${picture}[^"]*" aria-hidden="true"`));
	expect(html.match(/aria-hidden/g)).toHaveLength(1);
	expect(html).toMatch(/<\/div>\s*<p class="caption[^"]*">[^<]+<\/p>/);
});

test('the dumbbell and stack take their colours from app.css', () => {
	const css = readFileSync('src/app.css', 'utf8');
	const components = ['Dumbbell', 'WeightStack']
		.map((name) => readFileSync(`src/lib/workout/load-picture/${name}.svelte`, 'utf8'))
		.join('');
	const tokens = [...components.matchAll(/var\((--color-[\w-]+)\)/g)].map(([, token]) => token);

	expect(tokens).toContain('--color-action');
	expect(tokens.filter((token) => !css.includes(`${token}: `))).toEqual([]);
	expect(components).not.toMatch(/#[\da-f]{3,8}\b|\b(rgba?|hsla?|oklch|color-mix)\(/i);
});
