import { svelte } from '@sveltejs/vite-plugin-svelte';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { build, type Rolldown } from 'vite';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';

/** Only a real browser wraps a title, and picks the size for the width of the window. */
const CHROME = [
	process.env.CHROME_PATH,
	'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
	'/usr/bin/google-chrome'
].find((path) => path && existsSync(path));

/** The page's side margin on a phone, which `--page-side` in app.css gives. */
const PHONE_PAGE_SIDE = 20;

const HOST = `
<script>
	import Button from ${JSON.stringify(resolve('src/lib/ui/Button.svelte'))};
	import Icon from ${JSON.stringify(resolve('src/lib/ui/Icon.svelte'))};
	import PageHeader from ${JSON.stringify(resolve('src/lib/ui/PageHeader.svelte'))};

	let { title, hasBack } = $props();
</script>

{#snippet backButton()}
	<Button variant="round" label="Back"><Icon name="left" /></Button>
{/snippet}

<main style="padding: 0 var(--page-side)">
	<PageHeader {title} back={hasBack ? backButton : undefined} />
</main>
`;

/** A script that adds `showHeader(props)` to the page, with the real PageHeader in it. */
async function bundle() {
	const folder = mkdtempSync(join(tmpdir(), 'ironaut-page-header-'));
	try {
		symlinkSync(resolve('node_modules'), join(folder, 'node_modules'));
		// The back button asks for this, and has no link here.
		writeFileSync(join(folder, 'paths.js'), 'export const resolve = (path) => path;');
		writeFileSync(join(folder, 'Host.svelte'), HOST);
		writeFileSync(
			join(folder, 'main.js'),
			`import { mount } from 'svelte';
			import Host from './Host.svelte';
			window.showHeader = (props) => mount(Host, { target: document.body, props });`
		);
		const built = (await build({
			configFile: false,
			root: folder,
			logLevel: 'warn',
			plugins: [svelte({ configFile: false, compilerOptions: { css: 'injected' } })],
			resolve: { alias: { '$app/paths': join(folder, 'paths.js') } },
			build: {
				write: false,
				rolldownOptions: { input: join(folder, 'main.js'), output: { format: 'iife' } }
			}
		})) as Rolldown.RolldownOutput;
		return built.output[0].code;
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

/** Archivo's Latin letters, inside the stylesheet because this page has no server. */
function archivoStyles() {
	const file = 'node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2';
	const font = readFileSync(file).toString('base64');
	return `@font-face {
		font-family: 'Archivo Variable';
		font-weight: 100 900;
		font-stretch: 62% 125%;
		src: url(data:font/woff2;base64,${font}) format('woff2');
	}`;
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
	return () => page.close();
});

interface Header {
	title: string;
	hasBack: boolean;
	width: number;
	layout?: 'split';
}

/** Draws a header, and measures it once its font has loaded. */
async function measureHeader({ title, hasBack, width, layout }: Header) {
	await page.setViewport({ width, height: 844 });
	await page.setContent('<!doctype html><body></body>');
	await page.addStyleTag({ content: archivoStyles() + readFileSync('src/app.css', 'utf8') });
	await page.addScriptTag({ content: script });

	return page.evaluate(
		async (props, layout) => {
			if (layout) document.documentElement.dataset.layout = layout;
			(window as unknown as { showHeader: (props: object) => void }).showHeader(props);
			await document.fonts.load("850 32px 'Archivo Variable'");

			const heading = document.querySelector('h1')!;
			const words = document.createRange();
			words.selectNodeContents(heading);
			const style = getComputedStyle(heading);
			const icon = document.querySelector('header svg')?.getBoundingClientRect();
			return {
				font: {
					family: style.fontFamily.split(',')[0].replaceAll(/["']/g, ''),
					size: style.fontSize,
					weight: style.fontWeight,
					width: style.fontStretch
				},
				lines: new Set([...words.getClientRects()].map(({ top }) => top)).size,
				titleTop: heading.getBoundingClientRect().top,
				titleLeft: heading.getBoundingClientRect().left,
				iconBottom: icon?.bottom,
				pageWidth: document.documentElement.scrollWidth
			};
		},
		{ title, hasBack },
		layout
	);
}

test.each([
	{ place: 'a phone', width: 390, layout: undefined, size: '32px' },
	{ place: 'the split layout', width: 951, layout: 'split' as const, size: '32px' },
	{ place: 'a desktop', width: 1280, layout: undefined, size: '38px' }
])('on $place, a title is $size with and without a back button', async (example) => {
	const { width, layout, size } = example;
	const font = { family: 'Archivo Variable', size, weight: '850', width: '125%' };

	for (const hasBack of [true, false]) {
		const header = await measureHeader({ title: 'History', hasBack, width, layout });
		expect(header.font).toEqual(font);
	}
});

test('a long title on a phone wraps beside the back button', async () => {
	const header = await measureHeader({ title: 'Import from Strong', hasBack: true, width: 390 });

	expect(header.lines).toBe(2);
	expect(header.titleTop).toBeLessThan(header.iconBottom!);
	expect(header.pageWidth).toBe(390);
});

test('a title moved under the back button lines up with the page', async () => {
	const title = 'Remove bartholomewfitzgerald?';
	const header = await measureHeader({ title, hasBack: true, width: 390 });

	expect(header.titleTop).toBeGreaterThan(header.iconBottom!);
	expect(header.titleLeft).toBe(PHONE_PAGE_SIDE);
	expect(header.pageWidth).toBe(390);
});
