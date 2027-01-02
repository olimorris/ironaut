import { svelte } from '@sveltejs/vite-plugin-svelte';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { build, type Rolldown } from 'vite';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

/** Only a real browser runs transitions and lays the picture out. */
const CHROME = [
	process.env.CHROME_PATH,
	'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
	'/usr/bin/google-chrome'
].find((path) => path && existsSync(path));

/** A 350px wide page with one picture, and a way for a test to give it another load. */
const HOST = `
<script>
	import LoadPicture from ${JSON.stringify(resolve('src/lib/workout/load-picture/LoadPicture.svelte'))};

	let { size } = $props();
	let platesPerSideKg = $state([25, 15]);

	window.load = (plates) => (platesPerSideKg = plates);
</script>

<div style="width: 350px">
	<LoadPicture weightKg={100} unit="kg" {size} platesPerSide={{ platesPerSideKg }} />
</div>
`;

/** The host page as one script, with the real component in it. */
async function bundle() {
	const folder = mkdtempSync(join(tmpdir(), 'ironaut-load-picture-'));
	try {
		symlinkSync(resolve('node_modules'), join(folder, 'node_modules'));
		writeFileSync(join(folder, 'Host.svelte'), HOST);
		writeFileSync(
			join(folder, 'main.js'),
			`import { mount } from 'svelte';
			import Host from './Host.svelte';
			window.draw = (size) => mount(Host, { target: document.body, props: { size } });`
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

beforeAll(async () => {
	if (!CHROME) throw new Error('These tests need Google Chrome. Set CHROME_PATH to where it is.');
	script = await bundle();
	chrome = await puppeteer.launch({ executablePath: CHROME, headless: true });
}, 60_000);

afterAll(async () => {
	await chrome?.close();
});

async function open(size: 'large' | 'small', motion: 'reduce' | 'no-preference') {
	const page = await chrome.newPage();
	await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: motion }]);
	await page.setContent('<!doctype html><body></body>');
	await page.addStyleTag({ content: readFileSync('src/app.css', 'utf8') });
	await page.addScriptTag({ content: script });
	await page.evaluate(`draw('${size}')`);
	return page;
}

/** Changes the load, and says how long each plate's animation runs for, or null if it has none. */
const load = (page: Page, platesKg: number[]) =>
	page.evaluate(async (plates) => {
		(window as unknown as { load: (plates: number[]) => void }).load(plates);
		await new Promise(requestAnimationFrame);
		return [...document.querySelectorAll('.plate')].map(
			(plate) => plate.getAnimations()[0]?.effect?.getTiming().duration ?? null
		);
	}, platesKg);

const animations = (page: Page) => page.evaluate(() => document.getAnimations().length);

describe.each(['large', 'small'] as const)('the %s picture', (size) => {
	test('slides on only the plates that are added', async () => {
		const page = await open(size, 'no-preference');
		expect(await animations(page)).toBe(0);

		expect(await load(page, [25, 15, 15])).toEqual([null, null, 220]);
		await page.evaluate(() => document.getAnimations().forEach((animation) => animation.finish()));

		expect(await load(page, [25, 20, 15, 15])).toEqual([null, 220, null, null]);
		await page.close();
	});

	test('slides the first plates onto an empty bar', async () => {
		const page = await open(size, 'no-preference');
		await load(page, []);

		expect(await load(page, [10])).toEqual([220]);
		await page.close();
	});

	test('moves nothing for someone who asks for less motion', async () => {
		const page = await open(size, 'reduce');

		expect(await load(page, [25, 15, 10])).toEqual([null, null, null]);
		expect(await animations(page)).toBe(0);
		await page.close();
	});

	test('shows all of six plates a side at a width of 350px', async () => {
		const page = await open(size, 'reduce');
		await load(page, [25, 25, 25, 25, 25, 25]);

		const boxes = await page.$$eval('.plate', (plates) =>
			plates.map((plate) => {
				const { width, right } = plate.getBoundingClientRect();
				return { width, right };
			})
		);
		const left = await page.$eval('.barbell', (bar) => bar.getBoundingClientRect().left);

		expect(boxes).toHaveLength(6);
		expect(boxes.every((box) => box.width > 0 && box.right <= left + 350)).toBe(true);
		await page.close();
	});
});

test('numbers are drawn in Archivo, at 12px or more', async () => {
	const page = await open('large', 'reduce');

	const fonts = await page.$$eval('.number', (numbers) =>
		numbers.map((number) => {
			const { fontFamily, fontSize } = getComputedStyle(number);
			return { fontFamily, px: parseFloat(fontSize) };
		})
	);

	expect(fonts).toHaveLength(2);
	expect(fonts.every((font) => font.fontFamily.startsWith('"Archivo Variable"'))).toBe(true);
	expect(fonts.every((font) => font.px >= 12)).toBe(true);
	await page.close();
});
