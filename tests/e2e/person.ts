import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer, { type Browser, type ElementHandle, type Page } from 'puppeteer-core';
import { expect, vi } from 'vitest';
import type { Server } from './server.ts';

const CHROME_PATH = [
	process.env.CHROME_PATH,
	'/usr/bin/google-chrome',
	'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((path) => path && existsSync(path));

const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true };
const WAIT = { timeout: 20_000, interval: 50 };
/** Long enough for a panel to finish sliding in. */
const TAPPABLE_WAIT = { timeout: 5_000, interval: 50 };

/** The first one restores the setup from before the last change. */
const RESTORE_BUTTON = 'form[action="?/restore"] button';

export interface Account {
	username: string;
	email: string;
	password: string;
}

/** Whether it moves from one frame to the next, as in a panel that's sliding in. A tap could miss it. */
const isMoving = (target: ElementHandle) =>
	target.evaluate(async (element) => {
		const nextFrame = () => new Promise(requestAnimationFrame);
		await nextFrame();
		const before = element.getBoundingClientRect();
		await nextFrame();
		const after = element.getBoundingClientRect();
		return before.top !== after.top || before.left !== after.left;
	});

/** Someone using Ironaut on a phone. They only do what the screens let them. */
export class Person {
	private constructor(
		private browser: Browser,
		private page: Page,
		private origin: string,
		private account: Account,
		private downloadFolder: string
	) {}

	/** Opens a new browser and creates the server's first account in it. */
	static async signUp(server: Server, account: Account) {
		if (!CHROME_PATH) {
			throw new Error('The browser tests need Google Chrome. Set CHROME_PATH to where it is.');
		}
		const downloadFolder = mkdtempSync(join(tmpdir(), 'ironaut-e2e-downloads-'));
		const browser = await puppeteer.launch({
			executablePath: CHROME_PATH,
			downloadBehavior: { policy: 'allow', downloadPath: downloadFolder }
		});
		const [page] = await browser.pages();
		await page.setViewport(PHONE);

		const person = new Person(browser, page, server.origin, account, downloadFolder);
		await person.open('/setup');
		await person.fill('code', server.setupCode);
		await person.fill('username', account.username);
		await person.fill('email', account.email);
		await person.fill('password', account.password);
		await person.tapButton('Create account');
		await person.sees('Next workout');
		return person;
	}

	async open(path: string) {
		await this.page.goto(this.origin + path);
		// SvelteKit adds this once the page's script is running.
		await this.page.waitForSelector('#svelte-announcer');
	}

	readScreen() {
		return this.page.evaluate(() => document.body.innerText);
	}

	sees(text: string) {
		return vi.waitFor(async () => expect(await this.readScreen()).toContain(text), WAIT);
	}

	private async fill(field: string, text: string) {
		const input = await this.page.waitForSelector(`[name="${field}"]`, { visible: true });
		await input!.type(text);
	}

	/** Scrolls to the first match and taps it once it's still. Fails if something covers it. */
	private async tap(selector: string) {
		const target = await this.page.waitForSelector(selector, { visible: true });
		// Puppeteer doesn't scroll to what's behind the bottom bar, because it's in the window.
		await target!.evaluate((element) => element.scrollIntoView({ block: 'center' }));
		await vi.waitFor(async () => {
			if (await isMoving(target!)) throw new Error(`${selector} is still moving`);
			const coveringText = await target!.evaluate((element) => {
				const { left, top, width, height } = element.getBoundingClientRect();
				const topmost = document.elementFromPoint(left + width / 2, top + height / 2);
				// A label can cover its own input, because tapping it does the same.
				const isUncovered =
					element.contains(topmost) || topmost?.closest('label')?.control === element;
				return isUncovered ? null : (topmost?.textContent.trim() ?? '');
			});
			if (coveringText !== null) throw new Error(`"${coveringText}" covers ${selector}`);
		}, TAPPABLE_WAIT);
		await target!.tap();
	}

	tapButton(name: string) {
		return this.tap(`::-p-aria([name="${name}"][role="button"])`);
	}

	/** Makes a key that can read and propose. Returns the key. */
	async makeKey(name: string) {
		await this.open('/settings/connections/new-key');
		await this.fill('name', name);
		await this.tap('input[name="scope"][value="ironaut:read ironaut:propose"]');
		await this.fill('password', this.account.password);
		await this.tapButton('Make key');
		await this.sees('Your new key');
		return this.page.$eval('main pre code', (code) => code.textContent);
	}

	async addEquipment(piece: { name: string; type: string; weightsKg: number[] }) {
		await this.open('/settings/equipment');
		await this.tapButton('Add');
		await this.fill('name', piece.name);
		await this.tap(`input[name="type"][value="${piece.type}"]`);
		await this.tap('input[name="kind"][value="list"]');
		await this.fill('list', piece.weightsKg.join(' '));
		await this.tapButton('Add equipment');
		await this.sees(`Added ${piece.name}.`);
	}

	/** No screen shows the ID, so this asks the API as the person's browser. */
	async findEquipmentId(name: string) {
		const { equipment } = await this.page.evaluate(async () => {
			const reply = await fetch('/api/v1/equipment');
			return (await reply.json()) as { equipment: { id: string; name: string }[] };
		});
		const piece = equipment.find((piece) => piece.name === name);
		if (!piece) throw new Error(`There's no equipment called ${name}`);
		return piece.id;
	}

	/** What the Setup screen says the waiting proposal would change. */
	readProposedChanges() {
		return this.page.$$eval('.proposal > ul:first-of-type > li', (items) =>
			items.map((item) => item.textContent)
		);
	}

	async acceptProposal() {
		await this.tapButton('Accept');
		await this.sees('Accepted. Your setup is updated.');
	}

	/**
	 * Taps once to undo the last setup change, on the Setup screen that's already open. It uses the
	 * Undo in the message at the foot of the screen, if there is one, and otherwise Restore.
	 */
	async undoLastChange() {
		const undoInMessage = '[role="status"] ::-p-aria([name="Undo"][role="button"])';
		const hasUndoInMessage = (await this.page.$(undoInMessage)) !== null;
		await this.tap(hasUndoInMessage ? undoInMessage : RESTORE_BUTTON);
	}

	/** From now on, a restore never reaches the server, as if the connection had dropped. */
	async loseRestores() {
		// The service worker sends requests itself, where they can't be intercepted.
		await this.page.setBypassServiceWorker(true);
		await this.page.setRequestInterception(true);
		this.page.on('request', (request) => {
			if (request.url().includes('?/restore')) void request.abort('internetdisconnected');
			else void request.continue();
		});
	}

	/** Starts a workout from Today, and picks a weight for its first exercise, which has no history. */
	async startWorkout(dayName: string, startingWeight: string) {
		await this.open('/');
		await this.tapButton(`Start ${dayName}`);
		await this.sees('Starting weight');
		const input = await this.page.waitForSelector('main form input', { visible: true });
		await input!.type(startingWeight);
		await this.tapButton('Use this weight');
	}

	/** Uploads a setup file, which leaves its proposal waiting. */
	async importSetup(path: string) {
		await this.open('/setups');
		const input = await this.page.waitForSelector('input#setup-file');
		await input!.uploadFile(path);
		await this.tapButton('Import setup');
		await this.sees('Proposed change');
	}

	/** Downloads the setup file. Returns its path and what's in it. */
	async exportSetup() {
		await this.open('/setups');
		await this.tapButton('Export setup');
		const path = join(this.downloadFolder, 'ironaut-setup.json');
		// Chrome gives the file this name only once it has all arrived.
		await vi.waitFor(() => expect(existsSync(path)).toBe(true), WAIT);
		return { path, text: readFileSync(path, 'utf8') };
	}

	async close() {
		await this.browser.close();
		rmSync(this.downloadFolder, { recursive: true, force: true });
	}
}
