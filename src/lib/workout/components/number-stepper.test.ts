import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NumberStepper from './NumberStepper.svelte';

test.each([
	[1000, '1000'],
	[1002.5, '1002.5'],
	[82.504, '82.5'],
	[null, '']
])('the field shows %s as "%s"', (value, shown) => {
	const { body } = render(NumberStepper, {
		props: {
			label: 'Weight',
			value,
			unit: 'kg',
			spokenUnit: 'kilograms',
			nextDown: null,
			nextUp: null,
			downLabel: 'Less weight',
			upLabel: 'More weight',
			allowDecimals: true,
			onChange: () => {}
		}
	});

	expect(body).toContain(`value="${shown}"`);
});
