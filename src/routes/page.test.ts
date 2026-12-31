import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Page from './+page.svelte';

test('the front page says Ironaut', () => {
	const { head, body } = render(Page);

	expect(head).toContain('<title>Ironaut</title>');
	expect(body).toContain('<h1>Ironaut</h1>');
});

test('the front page has a button that signs out', () => {
	const { body } = render(Page);

	expect(body).toContain('action="?/signOut"');
	expect(body).toContain('Sign out');
});
