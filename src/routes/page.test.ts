import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import { defaultSetup } from '#lib/setup/index.ts';
import Page from './+page.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

const data = {
	accountId: 1,
	readAt: '2026-12-31T12:00:00.000Z',
	hasWaitingProposal: false,
	received: { revision: 1, setup: defaultSetup },
	exercises: [],
	weightUnit: 'kg' as const,
	equipment: [],
	platesKg: [],
	history: []
};
const props = { data, params: {}, form: null };

test('the front page says Today', () => {
	const { head, body } = render(Page, { props });

	expect(head).toContain('<title>Today - Ironaut</title>');
	expect(body).toMatch(/<h1[^>]*>Today<\/h1>/);
});

test('the front page has a button that signs out', () => {
	const { body } = render(Page, { props });

	expect(body).toContain('action="?/signOut"');
	expect(body).toContain('Sign out');
});
