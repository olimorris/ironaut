import { readdirSync, readFileSync } from 'node:fs';
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import Layout from '../../routes/+layout.svelte';
import {
	START_FROM_NAVIGATION,
	type StartFromNavigation
} from '#lib/offline/start-from-navigation.svelte.ts';
import BottomBar from './BottomBar.svelte';
import { navLinks, pagesWithoutNavigation } from './navigation.ts';
import SideColumn from './SideColumn.svelte';
import Sidebar from './Sidebar.svelte';

const page = vi.hoisted(() => ({
	route: { id: '/' as string | null },
	url: new URL('http://ironaut.test/')
}));
vi.mock('$app/state', () => ({ page }));

const PLACES = { 'bottom bar': BottomBar, 'side strip': SideColumn, sidebar: Sidebar };
type Place = keyof typeof PLACES;
const places = Object.keys(PLACES) as Place[];

/** Each link's name as a screen reader says it, its address, and whether it's the current page. */
const linksIn = (body: string) =>
	[...body.matchAll(/<a\s([^>]*)>(.*?)<\/a>/gs)]
		// The sidebar also links to the version and commit, which `Version.test.ts` covers.
		.filter(([, attributes]) => !attributes.includes('href="https://github.com/'))
		.map(([, attributes, inside]) => ({
			// Start is named by its label, because what it shows differs between the layouts.
			name:
				attributes.match(/aria-label="([^"]*)"/)?.[1] ??
				inside.replace(/<svg.*?<\/svg>|<[^>]*>/gs, '').trim(),
			current: attributes.includes('aria-current="page"')
		}));
const linksOf = (place: Place, current: string | null) =>
	linksIn(render(PLACES[place], { props: { current } }).body);

afterEach(() => {
	page.route.id = '/';
	page.url.pathname = '/';
	pagesWithoutNavigation.length = 0;
});

test.each(places)('the %s has every link of the one list, in its order', (place) => {
	expect(linksOf(place, '/').map(({ name }) => name)).toEqual(navLinks.map(({ label }) => label));
});

test('the list is Today, History, Start, Exercises and Setup', () => {
	expect(navLinks.map(({ label }) => label)).toEqual([
		'Today',
		'History',
		'Start',
		'Exercises',
		'Setup'
	]);
});

test('the links have the icons of the mockups', () => {
	expect(navLinks.map(({ icon }) => icon)).toEqual([
		'today',
		'clock',
		'barbell',
		'lines',
		'sliders'
	]);
});

test.each(places)('Start is marked in the %s on the workout page', (place) => {
	expect(linksOf(place, '/workout').filter(({ current }) => current)).toMatchObject([
		{ name: 'Start' }
	]);
});

/** Draws a place with what Start would open, as the layout gives it. */
const withStart = (place: Place, target: StartFromNavigation['target']) =>
	render(PLACES[place], {
		props: { current: '/' },
		context: new Map([[START_FROM_NAVIGATION, { target }]])
	}).body;

test.each(places)('Start in the %s is named after the workout, started or continued', (place) => {
	const names = (isInProgress: boolean) =>
		linksIn(withStart(place, { workoutName: 'Push', isInProgress })).map(({ name }) => name);

	expect(names(false)).toContain('Start Push');
	expect(names(true)).toContain('Continue Push');
});

test.each(places)('Start in the %s opens Today while there is no workout to name', (place) => {
	expect(withStart(place, undefined)).toMatch(
		/<a class="start[^"]*" href="[/]" aria-label="Start"/
	);
	expect(withStart(place, { workoutName: 'Push', isInProgress: false })).toMatch(
		/<a class="start[^"]*" href="[/]workout"/
	);
});

test.each(places)('History is marked in the %s while a past workout is open', (place) => {
	const marked = (current: string | null) => linksOf(place, current).filter((link) => link.current);

	expect(marked('/history/[session]')).toMatchObject([{ name: 'History' }]);

	// A page that can't be loaded has no route.
	page.url.pathname = '/history/some-workout';
	expect(marked(null)).toMatchObject([{ name: 'History' }]);
});

test.each(places)('only the current page is marked in the %s', (place) => {
	expect(linksOf(place, '/').filter(({ current }) => current)).toMatchObject([{ name: 'Today' }]);
	expect(linksOf(place, null).some(({ current }) => current)).toBe(false);
});

test('the sidebar links to GitHub, except on the offline page', () => {
	const sidebar = (current: string) => render(Sidebar, { props: { current } }).body;

	expect(sidebar('/')).toContain('aria-label="Ironaut on GitHub"');
	expect(sidebar('/offline')).not.toContain('https://github.com/');
});

test('the side strip shows icons, and keeps the names for screen readers', () => {
	const { body } = render(SideColumn, { props: { current: '/' } });
	const links = body.match(/<a\s.*?<\/a>/gs)!;

	expect(links).toHaveLength(navLinks.length);
	for (const link of links) {
		expect(link).toContain('<svg');
		expect(link).toMatch(/<span class="visually-hidden[^"]*">/);
	}
});

describe('the frame', () => {
	const children = createRawSnippet(() => ({ render: () => '<p>Content</p>' }));
	const frame = () => render(Layout, { props: { children } }).body;
	const count = (body: string) => body.match(/<nav\s/g)?.length ?? 0;

	test('has all three navigations, and CSS picks which shows', () => {
		expect(count(frame())).toBe(3);
	});

	test('marks only Setup, in all three navigations, while a change is waiting', () => {
		const marked = (hasWaitingProposal: boolean) =>
			linksIn(render(Layout, { props: { children, data: { hasWaitingProposal } } }).body)
				.map(({ name }) => name)
				.filter((name) => name.includes('a change is waiting'));

		expect(marked(true)).toEqual(Array(3).fill('Setup (a change is waiting)'));
		expect(marked(false)).toEqual([]);
	});

	test('has none on a page that hides it, and keeps the content', () => {
		pagesWithoutNavigation.push('/');

		expect(count(frame())).toBe(0);
		expect(frame()).toContain('<p>Content</p>');
	});
});

test('no wide-screen style applies to a folding phone open on its side', () => {
	const unguarded = readdirSync('src', { recursive: true, encoding: 'utf8' })
		.filter((file) => /\.(svelte|css)$/.test(file))
		.flatMap((file) => {
			const source = readFileSync(`src/${file}`, 'utf8');
			// Each wide media query's block, up to the brace that closes it at the same indent.
			const blocks = source.matchAll(/^(\t*)@media \(min-width: 768px\) \{\n(.*?)^\1\}/gms);
			return [...blocks].flatMap(([, , block]) =>
				[...block.matchAll(/^[^{}]+(?=\{)/gm)]
					.map(([selector]) => selector.replace(/\/\*.*?\*\//gs, '').trim())
					.filter((selector) => !selector.includes(":not([data-layout='split'])"))
					.map((selector) => `${file}: ${selector}`)
			);
		});

	expect(unguarded).toEqual([]);
});

test('the page links the manifest, which opens Ironaut as an installed app', () => {
	expect(readFileSync('src/app.html', 'utf8')).toMatch(
		/<link rel="manifest" href="%sveltekit\.assets%\/manifest\.webmanifest"/
	);
	expect(JSON.parse(readFileSync('static/manifest.webmanifest', 'utf8'))).toMatchObject({
		name: 'Ironaut',
		display: 'standalone'
	});
});
