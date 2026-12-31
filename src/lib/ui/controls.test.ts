import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AppearanceSwitch from './AppearanceSwitch.svelte';
import Button from './Button.svelte';
import Switch from './Switch.svelte';
import TextField from './TextField.svelte';

test.each([
	['button', {}],
	['link', { href: '/' as const }]
])('an outlined %s keeps the aria-label it is given', (_, props) => {
	const children = createRawSnippet(() => ({ render: () => '<svg></svg>' }));
	const { body } = render(Button, {
		props: { variant: 'outlined', 'aria-label': 'Start workout', children, ...props }
	});

	expect(body).toContain('aria-label="Start workout"');
});

test('a switch is a named group with only the current option selected', () => {
	const { body } = render(Switch, {
		props: {
			label: 'Units',
			options: [
				{ value: 'kg', label: 'kg' },
				{ value: 'lb', label: 'lb' }
			],
			value: 'lb'
		}
	});
	const radios = body.match(/<input[^>]*>/g)!;

	expect(body).toMatch(/role="radiogroup" aria-label="Units"/);
	expect(radios.map((radio) => /\bchecked\b/.test(radio))).toEqual([false, true]);
	// Arrow keys only move between radios that share a name.
	expect(new Set(radios.map((radio) => radio.match(/ name="([^"]+)"/)![1])).size).toBe(1);
});

test('the Appearance switch offers Light, Dark and Match device', () => {
	const { body } = render(AppearanceSwitch);
	const values = [...body.matchAll(/<input[^>]*value="(\w+)"/g)].map(([, value]) => value);

	expect(values).toEqual(['light', 'dark', 'device']);
});

test.each(['search', 'row'] as const)('the label of a %s field belongs to its input', (variant) => {
	const { body } = render(TextField, { props: { variant, label: 'Weight', value: '80' } });
	const [, id, label] = body.match(/<label for="([^"]+)"[^>]*>([^<]+)</)!;
	const input = body.match(/<input[^>]*>/)![0];

	expect(label).toBe('Weight');
	expect(input).toContain(`id="${id}"`);
	expect(input).toContain('value="80"');
});
