import { svelte } from '@sveltejs/vite-plugin-svelte';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { build, type Rolldown } from 'vite';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';

/** Only a real browser works out where a section's edges are. */
const CHROME = [
	process.env.CHROME_PATH,
	'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
	'/usr/bin/google-chrome'
].find((path) => path && existsSync(path));

/** What a folding phone's side strip takes from the right of the screen. */
const STRIP_WIDTH = 84;

const component = (name: string) => JSON.stringify(resolve(`src/lib/ui/${name}.svelte`));

/** Two sections in the app's own frame, in one column or in the first of two panes. */
const HOST = `
<script>
	import Layout from ${JSON.stringify(resolve('src/routes/+layout.svelte'))};
	import Card from ${component('Card')};
	import Panel from ${component('Panel')};
	import TwoPanes from ${component('TwoPanes')};

	let { hasPanes = false, isPanelOpen = false } = $props();
</script>

{#snippet sections()}
	<Card id="first"><span>First</span></Card>
	<Card id="second">Second</Card>
{/snippet}

<Layout>
	{#if hasPanes}
		<TwoPanes first={sections}>
			{#snippet second()}<Card id="other-pane">Other pane</Card>{/snippet}
		</TwoPanes>
	{:else}
		{@render sections()}
	{/if}
	<Panel open={isPanelOpen} title="Panel"><Card id="in-panel">In the panel</Card></Panel>
</Layout>
`;

/** A script that adds `showPage(props)` to the page, with the real frame and components in it. */
async function bundle() {
	const folder = mkdtempSync(join(tmpdir(), 'ironaut-card-'));
	const write = (name: string, source: string) => writeFileSync(join(folder, name), source);
	try {
		symlinkSync(resolve('node_modules'), join(folder, 'node_modules'));
		write('paths.js', 'export const resolve = (path) => path;');
		write(
			'state.js',
			"export const page = { route: { id: '/' }, url: new URL('http://ironaut') }; export const navigating = { to: null };"
		);
		// Nothing here goes to another page.
		write('navigation.js', 'export const goto = () => {}; export const beforeNavigate = () => {};');
		// Start in the navigation works from storage, which this page has none of.
		write(
			'start.js',
			`export const START_FROM_NAVIGATION = Symbol();
			export class StartFromNavigation {
				problem = null;
				watch = () => () => {};
				refresh() {}
			}`
		);
		write('Nothing.svelte', '');
		write('nothing.css', '');
		write('Host.svelte', HOST);
		write(
			'main.js',
			`import { mount } from 'svelte';
			import Host from './Host.svelte';
			window.showPage = (props) => mount(Host, { target: document.body, props });`
		);
		const built = (await build({
			configFile: false,
			root: folder,
			logLevel: 'warn',
			plugins: [svelte({ configFile: false, compilerOptions: { css: 'injected' } })],
			define: { __VERSION__: '"1.0.0"', __COMMIT__: 'null' },
			resolve: {
				alias: [
					{ find: '$app/paths', replacement: join(folder, 'paths.js') },
					{ find: '$app/state', replacement: join(folder, 'state.js') },
					{ find: '$app/navigation', replacement: join(folder, 'navigation.js') },
					// The frame's messages about the connection need a server.
					{
						find: /^#lib\/offline\/\w+\.svelte$/,
						replacement: join(folder, 'Nothing.svelte')
					},
					{
						find: /^#lib\/offline\/start-from-navigation\.svelte\.ts$/,
						replacement: join(folder, 'start.js')
					},
					// The page adds the app's styles itself, and the font makes no difference here.
					{ find: /^(@fontsource.*|\.\.\/app\.css)$/, replacement: join(folder, 'nothing.css') }
				]
			},
			build: {
				write: false,
				rolldownOptions: { input: join(folder, 'main.js'), output: { format: 'iife' } }
			}
		})) as Rolldown.RolldownOutput;
		return built.output.find((file) => file.type === 'chunk')!.code;
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

let script: string;
let chrome: Browser;
let page: Page;

beforeAll(async () => {
	if (!CHROME) throw new Error('These tests need Google Chrome. Set CHROME_PATH to where it is.');
	script = await bundle();
	chrome = await puppeteer.launch({ executablePath: CHROME, headless: true });
}, 60_000);

afterAll(async () => {
	await chrome?.close();
});

beforeEach(async () => {
	page = await chrome.newPage();
	// Without motion, a panel is in place as soon as it opens.
	await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
	return () => page.close();
});

interface Screen {
	width: number;
	layout?: 'column' | 'split' | 'upright';
	hasPanes?: boolean;
	isPanelOpen?: boolean;
}

async function showPage({ width, layout, ...props }: Screen) {
	await page.setViewport({ width, height: 800 });
	await page.setContent('<!doctype html><body></body>');
	await page.addStyleTag({ content: readFileSync('src/app.css', 'utf8') });
	await page.addScriptTag({ content: script });
	await page.evaluate(
		(props, layout) => {
			if (layout) document.documentElement.dataset.layout = layout;
			(window as unknown as { showPage: (props: object) => void }).showPage(props);
		},
		props,
		layout
	);
}

/** Where an element is on the screen, and how round its corners are. */
const measure = (selector: string) =>
	page.$eval(selector, (element) => {
		const { left, right, top, bottom } = element.getBoundingClientRect();
		return { left, right, top, bottom, corners: getComputedStyle(element).borderRadius };
	});

async function measureGap() {
	const [first, second] = [await measure('#first'), await measure('#second')];
	return second.top - first.bottom;
}

const readPageWidth = () => page.evaluate(() => document.documentElement.scrollWidth);

test.each([
	{ place: 'a phone', width: 390, layout: undefined, rightEdge: 390 },
	{ place: 'a closed folding phone', width: 466, layout: 'column', rightEdge: 466 - STRIP_WIDTH },
	{ place: 'a folding phone held upright', width: 669, layout: 'upright', rightEdge: 669 }
] as const)('on $place, a section runs edge to edge', async ({ width, layout, rightEdge }) => {
	await showPage({ width, layout });

	expect(await measure('#first')).toMatchObject({ left: 0, right: rightEdge, corners: '0px' });
	expect((await measure('#first span')).left).toBe(20);
	expect(await measureGap()).toBe(8);
	expect(await readPageWidth()).toBe(width);
});

test('in the split layout, a section stops at the fold and at the side strip', async () => {
	const width = 951;
	const fold = width / 2;
	await showPage({ width, layout: 'split', hasPanes: true });

	expect(await measure('#first')).toMatchObject({ left: 0, right: fold, corners: '0px' });
	expect(await measure('#other-pane')).toMatchObject({
		left: fold,
		right: width - STRIP_WIDTH,
		corners: '0px'
	});
	expect(await measureGap()).toBe(8);
});

test("on a desktop, a section is a rounded panel inside the page's margins", async () => {
	await showPage({ width: 1280 });

	const main = await measure('main');
	expect(await measure('#first')).toMatchObject({
		left: main.left + 36,
		right: main.right - 36,
		corners: '16px'
	});
	expect(await measureGap()).toBe(8);
});

test.each([
	{ place: 'a phone', width: 390, layout: undefined },
	{ place: 'the split layout', width: 951, layout: 'split' },
	{ place: 'a desktop', width: 1280, layout: undefined }
] as const)("on $place, a section reaches its panel's edges", async ({ width, layout }) => {
	await showPage({ width, layout, isPanelOpen: true });

	const panel = await measure('.panel');
	expect(await measure('#in-panel')).toMatchObject({
		left: panel.left,
		right: panel.right,
		corners: '0px'
	});
	const sidewaysScroll = await page.$eval(
		'.panel',
		(panel) => panel.scrollWidth - panel.clientWidth
	);
	expect(sidewaysScroll).toBe(0);
});
