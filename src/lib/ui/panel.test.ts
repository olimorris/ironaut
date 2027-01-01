import { svelte } from '@sveltejs/vite-plugin-svelte';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { build, type Rolldown } from 'vite';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

/** Only a real browser opens a dialog, and sends its close event some time after it's closed. */
const CHROME = [
	process.env.CHROME_PATH,
	'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
	'/usr/bin/google-chrome'
].find((path) => path && existsSync(path));

/** A page with two panels, one of them with an exercise search, and the buttons that open them. */
const HOST = `
<script>
	import Panel from ${JSON.stringify(resolve('src/lib/ui/Panel.svelte'))};
	import ExercisePicker from ${JSON.stringify(resolve('src/lib/ui/ExercisePicker.svelte'))};

	const exercises = Array.from({ length: 40 }, (_, i) => ({
		id: String(i),
		name: i < 2 ? 'Carry ' + i : 'Press ' + i,
		equipment: 'barbell',
		mainMuscles: ['abs'],
		secondaryMuscles: [],
		isCustom: false,
		isHidden: false
	}));

	let open = $state(false);
	let isPicking = $state(false);
	let closes = $state(0);
</script>

<button id="opener" onclick={() => (open = true)}>Open</button>
<output>{closes}</output>
<Panel bind:open title="Rest" onclose={() => closes++}>
	<input />
	<button id="done" onclick={() => (open = false)}>Done</button>
</Panel>

<button id="picker-opener" onclick={() => (isPicking = true)}>Pick</button>
<Panel bind:open={isPicking} title="Add exercise">
	<button>Add as a new exercise</button>
	<ExercisePicker {exercises} />
</Panel>
`;

/** The host page as one script, with the real Panel in it. */
async function bundle() {
	const folder = mkdtempSync(join(tmpdir(), 'ironaut-panel-'));
	try {
		symlinkSync(resolve('node_modules'), join(folder, 'node_modules'));
		// The panel's buttons ask for this, and these have no links.
		writeFileSync(join(folder, 'paths.js'), 'export const resolve = (path) => path;');
		writeFileSync(join(folder, 'Host.svelte'), HOST);
		writeFileSync(
			join(folder, 'main.js'),
			`import { mount } from 'svelte';
			import Host from './Host.svelte';
			mount(Host, { target: document.body });`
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
	// Without motion, the panel is in place as soon as it opens.
	await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
	await page.setContent('<!doctype html><body></body>');
	// The panel's size and spacing come from the shared tokens.
	await page.addStyleTag({ content: readFileSync('src/app.css', 'utf8') });
	await page.addScriptTag({ content: script });
	return () => page.close();
});

const CLOSE = 'button[aria-label="Close"]';

/** Opens the panel as someone would, so that the opener has the focus to give back. */
async function openPanel() {
	await page.click('#opener');
	await page.waitForSelector('dialog[open] .panel');
}

const closes = () => page.$eval('output', (output) => Number(output.textContent));

/** Waits until the panel has closed and the page has been told. */
const closed = () =>
	vi.waitFor(async () => {
		expect(await page.$('dialog[open]')).toBeNull();
		expect(await page.$('dialog .panel')).toBeNull();
		expect(await closes()).toBe(1);
	});

const focused = () => page.evaluate(() => document.activeElement?.id);

test('stays open when it is reopened before the close event arrives', async () => {
	await openPanel();

	await page.evaluate(async (close) => {
		const dialog = document.querySelector('dialog')!;
		const arrived = new Promise((done) => dialog.addEventListener('close', done, { once: true }));
		document.querySelector<HTMLElement>(close)!.click();
		// The page takes in the first press before the second, as it does between two taps.
		await Promise.resolve();
		document.querySelector<HTMLElement>('#opener')!.click();
		await arrived;
	}, CLOSE);

	expect(await page.$('dialog[open] .panel')).not.toBeNull();
	// The page isn't told that a panel it has open again closed.
	expect(await closes()).toBe(0);
	await page.click(CLOSE);
	await closed();
});

test.each([
	['its close button', () => page.click(CLOSE)],
	['Escape', () => page.keyboard.press('Escape')],
	['a tap on the page behind', () => page.mouse.click(5, 5)],
	['the page', () => page.click('#done')]
])('is closed by %s, and gives the focus back', async (_, close) => {
	await openPanel();
	await page.type('input', 'typed');

	await close();

	await closed();
	expect(await focused()).toBe('opener');

	// What was typed goes with it.
	await openPanel();
	expect(await page.$eval('input', (input) => input.value)).toBe('');
});

const SEARCH = 'input[type="search"]';

/** Where the top of the panel and of the search box are, and how tall the panel is. */
const places = () =>
	page.evaluate((search) => {
		const panel = document.querySelector('dialog[open] .panel')!.getBoundingClientRect();
		const box = document.querySelector(search)?.getBoundingClientRect();
		return { panel: panel.top, search: box?.top, height: panel.height };
	}, SEARCH);

/** Replaces what's in the search box, and waits for that many results. */
async function search(query: string, results: number) {
	await page.$eval(SEARCH, (input) => (input as HTMLInputElement).select());
	await page.keyboard.press('Backspace');
	await page.type(SEARCH, query);
	await page.waitForFunction(
		(count) => document.querySelectorAll('dialog[open] li').length === count,
		{},
		results
	);
}

describe.each([
	['a phone', { width: 390, height: 844 }],
	['a desktop', { width: 1280, height: 800 }]
])('on %s', (_, viewport) => {
	beforeEach(() => page.setViewport(viewport));

	test.each([
		['at the top', () => 0],
		['scrolled down a little', () => 60],
		['scrolled until the search box is at the top', (toSearch: number) => toSearch]
	])('the search box stays put as the results change, %s', async (_, scrollTo) => {
		await page.click('#picker-opener');
		await page.click(SEARCH);
		const opened = await places();
		const top = scrollTo(opened.search! - opened.panel);
		await page.$eval('dialog[open] .panel', (panel, top) => (panel.scrollTop = top), top);
		const before = await places();

		for (const [query, results] of [
			['carry', 2],
			['nothing like it', 0],
			['', 40]
		] as const) {
			await search(query, results);
			expect(await places(), query).toEqual(before);
		}

		// Nor does it move when the focus leaves the search, as it does when a button is pressed.
		await search('nothing like it', 0);
		await page.$eval(SEARCH, (input) => (input as HTMLInputElement).blur());
		expect(await places()).toEqual(before);
	});

	test('a panel without an exercise search is only as tall as what is in it', async () => {
		await openPanel();

		expect((await places()).height).toBeLessThan(viewport.height / 2);
	});
});
