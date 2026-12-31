import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import RootLayout from '../+layout.svelte';

const page = vi.hoisted(() => ({ route: { id: '/' } }));
vi.mock('$app/state', () => ({ page }));

/** The page at this route, as the frame around every page shows it. */
function frameAt(routeId: string) {
	page.route.id = routeId;
	const children = createRawSnippet(() => ({ render: () => '<p>Content</p>' }));
	return render(RootLayout, { props: { children } }).body;
}

test.each(['/(auth)/setup', '/(auth)/sign-in', '/(auth)/invite', '/oauth/authorize'])(
	"%s doesn't show the app's navigation",
	(route) => {
		expect(frameAt(route)).toContain('<p>Content</p>');
		expect(frameAt(route)).not.toContain('<nav');
	}
);

test('the front page does', () => {
	expect(frameAt('/')).toContain('<nav');
});
