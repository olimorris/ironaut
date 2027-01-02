import { svelte } from '@sveltejs/vite-plugin-svelte';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { render } from 'svelte/server';
import { build, type Rolldown } from 'vite';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import Wordmark from './Wordmark.svelte';

/** Only a real browser applies the theme's CSS and measures the mark. */
const CHROME = [
	process.env.CHROME_PATH,
	'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
	'/usr/bin/google-chrome'
].find((path) => path && existsSync(path));

/** From the artwork: the visor, and the drawing's right edge, in the units of its viewBox. */
const VIEW_BOX = { left: 132, width: 760 };
const VISOR_WIDTH = 372;
const DRAWING_RIGHT = 784;

test('a screen reader hears the name once', () => {
	const { body } = render(Wordmark);
	const words = body.replace(/<[^>]*>/g, '').trim();
	const images = body.match(/<img[^>]*>/g)!;

	expect(words).toBe('Ironaut');
	expect(images).toHaveLength(2);
	for (const image of images) expect(image).toMatch(/\salt(="")?[\s/>]/);
});

/** A script that puts the real Wordmark on the page. */
async function bundle() {
	const folder = mkdtempSync(join(tmpdir(), 'ironaut-wordmark-'));
	try {
		symlinkSync(resolve('node_modules'), join(folder, 'node_modules'));
		writeFileSync(
			join(folder, 'main.js'),
			`import { mount } from 'svelte';
			import Wordmark from ${JSON.stringify(resolve('src/lib/ui/Wordmark.svelte'))};
			mount(Wordmark, { target: document.body });`
		);
		const built = (await build({
			configFile: false,
			root: folder,
			logLevel: 'warn',
			plugins: [svelte({ configFile: false, compilerOptions: { css: 'injected' } })],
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

async function draw(device: 'light' | 'dark', choice?: 'light' | 'dark') {
	await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: device }]);
	await page.setContent('<!doctype html><body></body>');
	await page.addStyleTag({ content: readFileSync('src/app.css', 'utf8') });
	if (choice) {
		await page.evaluate((theme) => (document.documentElement.dataset.theme = theme), choice);
	}
	await page.addScriptTag({ content: script });
	await page.waitForFunction(() => [...document.images].every((image) => image.complete));
}

/** The artwork of each mark that shows. */
const shownArtwork = () =>
	page.$$eval('img', (images) =>
		images
			.filter((image) => image.getClientRects().length > 0)
			.map((image) => decodeURIComponent(image.src))
	);

test.each([
	{ device: 'light' as const, choice: undefined, shown: 'light' },
	{ device: 'dark' as const, choice: undefined, shown: 'dark' },
	{ device: 'light' as const, choice: 'dark' as const, shown: 'dark' },
	{ device: 'dark' as const, choice: 'light' as const, shown: 'light' }
])(
	'on a $device device with $choice chosen, the $shown mark shows',
	async ({ device, choice, shown }) => {
		await draw(device, choice);

		const artwork = await shownArtwork();
		expect(artwork).toHaveLength(1);
		// Each file names its gradients after its theme.
		expect(artwork[0]).toContain(`${shown}-iron`);
	}
);

test('the name is at least half the visor away from the mark', async () => {
	await draw('light');
	const { mark, nameLeft } = await page.evaluate(() => {
		const image = [...document.images].find((image) => image.getClientRects().length > 0)!;
		const name = document.createRange();
		name.selectNodeContents(image.parentElement!.lastChild!);
		const { left, width } = image.getBoundingClientRect();
		return { mark: { left, width }, nameLeft: name.getBoundingClientRect().left };
	});

	const pixels = mark.width / VIEW_BOX.width;
	const drawingRight = mark.left + (DRAWING_RIGHT - VIEW_BOX.left) * pixels;
	expect(nameLeft - drawingRight).toBeGreaterThanOrEqual((VISOR_WIDTH / 2) * pixels);
});
