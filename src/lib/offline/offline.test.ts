import { expect, test, vi } from 'vitest';
import {
	open,
	page,
	press,
	pressNamed,
	reopen,
	see,
	seeGone,
	site,
	SOON,
	startApp,
	text,
	use,
	heading
} from './testing.ts';

/** Opening pages without a connection. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
// Gives the app a page that fails, to tell its own errors apart from having no connection.
startApp([
	[
		'src/routes/exercises/+page.server.ts',
		'=> {',
		"=> {\n\tthrow error(503, 'The exercises broke');"
	],
	[
		'src/routes/exercises/+page.server.ts',
		'import type { ',
		"import { error } from '@sveltejs/kit';\nimport type { "
	]
]);

test('after one visit, Today opens in the usual layout with the server stopped', async () => {
	await use();
	await site.set('stopped');
	await reopen();

	await see("There's no connection.");
	await see('Next workout');
	expect(await heading()).toBe('Today');
	expect(await page.title()).toBe('Today - Ironaut');
	const current = await page.$$eval('nav a[aria-current="page"]', (links) =>
		links.map((link) => link.getAttribute('href'))
	);
	expect(new Set(current)).toEqual(new Set(['/']));

	await site.set('up');
	await see('Next workout');
	await seeGone("There's no connection.");
});

test('every other page is named, says it needs a connection, and can be tried again', async () => {
	await use();
	await site.set('stopped');
	const titles = {
		'/history': 'History',
		'/history/00000000-0000-4000-8000-000000000001': 'Workout history',
		'/exercises': 'Exercises',
		'/setups': 'Setup',
		'/settings': 'Settings',
		'/settings/equipment': 'Equipment',
		'/settings/import': 'Import from Strong',
		'/settings/people': 'People',
		'/settings/password': 'Change password',
		'/settings/two-factor': 'Two-factor sign-in',
		'/settings/connections': 'Connections',
		'/settings/connections/new-key': 'Connections',
		'/settings/clear-data': 'Clear data',
		'/oauth/authorize?client_id=x': 'Connect an app',
		'/sign-in': 'Sign in'
	};
	for (const [path, title] of Object.entries(titles)) {
		await open(path);
		await see('needs a connection');
		expect(await heading(), path).toBe(title);
		expect(await text(), path).toContain('Try again');
		expect(await text(), path).toContain('Go to Today');
	}

	await open('/settings/clear-data');
	await see('Clearing data needs a connection.');

	await open('/workout');
	await see("There's no workout in progress. Start one from Today.");
	expect(await heading()).toBe('Workout');

	// From the navigation.
	await open('/');
	for (const [path, title] of [
		['/history', 'History'],
		['/exercises', 'Exercises'],
		['/setups', 'Setup']
	]) {
		await press(`nav a[href="${path}"]`);
		await vi.waitFor(async () => expect(await heading()).toBe(title), SOON);
	}
	await press('main a[href="/settings"]');
	await see('So does signing out.');
	await pressNamed('Go to Today');
	await see('Next workout');

	await open('/settings');
	await site.set('up');
	await pressNamed('Try again');
	await see('Weight unit');
});

test('signing out offline says that they are still signed in', async () => {
	await use();
	await site.set('stopped');
	await press('form[action="?/signOut"] button');
	await see("You're still signed in");

	await site.set('up');
	await see('Next workout');
});

test('no answer in 10 seconds counts as offline', async () => {
	await use();
	await site.set('silent');
	const started = Date.now();
	await reopen();
	await see('Next workout');
	const took = Date.now() - started;
	expect(took).toBeGreaterThan(9000);
	expect(took).toBeLessThan(15_000);
});

test("a proxy's 502 counts as offline, and Ironaut's own error is shown as it is", async () => {
	await use();
	await site.set(502);
	await reopen();
	await see('Next workout');
	await press('nav a[href="/history"]');
	await see('Seeing your past workouts needs a connection.');

	await site.set('up');
	await open('/exercises');
	await see('The exercises broke');
	expect(await heading()).toBe('503');
	await open('/');
	await press('nav a[href="/exercises"]');
	await see('The exercises broke');
	expect(await text()).not.toContain('needs a connection');
});
