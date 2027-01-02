import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer, {
	type Browser,
	type CDPSession,
	type Dialog,
	type ElementHandle,
	type Page
} from 'puppeteer-core';
import { expect, vi } from 'vitest';
import { findExercise } from '#lib/exercises/index.ts';
import type { SessionWithSets } from '#lib/history/index.ts';
import type { Setup } from '#lib/setup/index.ts';
import { DUO_POSITIONS, findProblems, type DuoPosition } from './duo.ts';
import { describeScreen, openPage } from './page-errors.ts';
import type { Server } from './server.ts';

const CHROME_PATH = [
	process.env.CHROME_PATH,
	'/usr/bin/google-chrome',
	'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((path) => path && existsSync(path));

const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true };
const DESKTOP = { width: 1280, height: 800 };
const WAIT = { timeout: 20_000, interval: 50 };
/** Long enough for a panel to finish sliding in. */
const TAPPABLE_WAIT = { timeout: 5_000, interval: 50 };

/** The first one restores the setup from before the last change. */
const RESTORE_BUTTON = 'form[action="?/restore"] button';

/** The exercise and set number, which change after each set. It's only there during a workout. */
const PLACE_IN_WORKOUT = 'main [aria-live="polite"]';
const REPS_FIELD = '::-p-aria([name="Reps"][role="textbox"])';
const WEIGHT_FIELD = '.workout-screen input[inputmode="decimal"]';

export interface LoggedSet {
	exercise: string;
	weightKg: number;
	fullReps: number;
}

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

/** Opens Chrome at phone size. The profile folder is what the phone keeps when the app closes. */
async function openPhone(profileFolder: string, downloadFolder: string) {
	if (!CHROME_PATH) {
		throw new Error('The browser tests need Google Chrome. Set CHROME_PATH to where it is.');
	}
	const browser = await puppeteer.launch({
		executablePath: CHROME_PATH,
		userDataDir: profileFolder,
		downloadBehavior: { policy: 'allow', downloadPath: downloadFolder }
	});
	const [page] = await browser.pages();
	await page.setViewport(PHONE);
	return { browser, page };
}

/** Someone using Ironaut on a phone. They only do what the screens let them. */
export class Person {
	/** Set once the phone is an iPhone Duo, whose positions it controls. */
	private duo?: { devtools: CDPSession; position: DuoPosition };

	private constructor(
		private browser: Browser,
		private page: Page,
		private server: Server,
		private account: Account,
		private profileFolder: string,
		private downloadFolder: string
	) {}

	/** Opens a new browser and creates the server's first account in it. */
	static async signUp(server: Server, account: Account) {
		const profileFolder = mkdtempSync(join(tmpdir(), 'ironaut-e2e-profile-'));
		const downloadFolder = mkdtempSync(join(tmpdir(), 'ironaut-e2e-downloads-'));
		const { browser, page } = await openPhone(profileFolder, downloadFolder);

		const person = new Person(browser, page, server, account, profileFolder, downloadFolder);
		await person.open('/setup');
		await person.fill('code', server.setupCode);
		await person.fill('username', account.username);
		await person.fill('email', account.email);
		await person.fill('password', account.password);
		await person.tapButton('Create account');
		await person.sees('Next workout');
		return person;
	}

	/**
	 * Makes the phone an iPhone Duo with Ironaut opened from its home screen icon, and closes it. Open a
	 * page afterwards.
	 */
	async useDuo() {
		await this.page.evaluateOnNewDocument(() =>
			Object.defineProperty(navigator, 'standalone', { value: true })
		);
		this.duo = { devtools: await this.page.createCDPSession(), position: 'closed' };
		await this.setDuoSize('closed');
	}

	/** Folds or turns the Duo, and waits for the page's layout to follow. */
	async holdDuo(position: DuoPosition) {
		await this.setDuoSize(position);
		const { layout, side } = DUO_POSITIONS[position];
		await this.waitForLayout(layout, side);
	}

	/** An on-screen keyboard takes the foot of the page, which leaves it this tall. */
	async holdDuoWithKeyboard(position: DuoPosition, height: number) {
		await this.setDuoSize(position, height);
		await this.waitForLayout(DUO_POSITIONS[position].layout, DUO_POSITIONS[position].side);
	}

	/**
	 * Takes the Duo's layout away for a moment, as can happen part way through a fold, and has the
	 * browser act on that before it next draws the page.
	 */
	async loseDuoLayoutForAMoment() {
		await this.page.evaluate(async () => {
			const root = document.documentElement;
			const layout = root.dataset.layout!;
			delete root.dataset.layout;
			// Measuring makes the browser apply the styles now.
			root.getBoundingClientRect();
			await new Promise((done) => setTimeout(done, 50));
			root.dataset.layout = layout;
		});
	}

	private async setDuoSize(position: DuoPosition, height?: number) {
		const size = DUO_POSITIONS[position];
		this.duo!.position = position;
		await this.duo!.devtools.send('Emulation.setSafeAreaInsetsOverride', { insets: size.insets });
		await this.page.setViewport({ ...PHONE, width: size.width, height: height ?? size.height });
		// The page handles a new size on its next frame. Moving the focus before then changes what it
		// makes of it: with the keyboard up, it only keeps its layout while a field has the focus.
		await this.page.evaluate(
			() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
		);
	}

	private async waitForLayout(layout: string, side: string) {
		await this.page.waitForFunction(
			(layout, side) => {
				const { dataset } = document.documentElement;
				return (dataset.layout ?? '') === layout && (dataset.side ?? '') === side;
			},
			{ timeout: 5_000 },
			layout,
			side
		);
	}

	/** What doesn't fit on the Duo as it's held now. */
	async findLayoutProblems() {
		await this.waitForAnimations();
		return this.page.evaluate(findProblems, DUO_POSITIONS[this.duo!.position]);
	}

	/** A panel that's sliding in isn't where it will be. */
	private async waitForAnimations() {
		await this.page.waitForFunction(() =>
			document.getAnimations().every((animation) => animation.playState !== 'running')
		);
	}

	/** As `findLayoutProblems`, on an ordinary phone or desktop of this size. */
	async findLayoutProblemsAtSize(width: number, height: number) {
		await this.page.setViewport({ ...PHONE, width, height });
		await this.waitForAnimations();
		const problems = await this.page.evaluate(findProblems, {
			width,
			height,
			insets: { right: 0, bottom: 0 },
			layout: '',
			side: ''
		});
		await this.page.setViewport(PHONE);
		return problems;
	}

	/** Widens the window to a desktop's. The browser reloads the page, so open one after this. */
	async useDesktop() {
		await this.page.setViewport(DESKTOP);
	}

	/** How big the first match is on the screen, in pixels. */
	async readSize(selector: string) {
		const target = await this.waitToSee(selector);
		return target!.evaluate((element) => {
			const { width, height } = element.getBoundingClientRect();
			return { width, height };
		});
	}

	/** What the open panel says, or null if none is open. */
	readPanel() {
		return this.page.evaluate(
			() => document.querySelector<HTMLElement>('dialog[open]')?.innerText ?? null
		);
	}

	/** Whether what has the focus would bring up a phone's keyboard. */
	isTyping() {
		return this.page.evaluate(() => document.activeElement!.matches('input, textarea'));
	}

	/** Picks a file in the file field on the screen. */
	async chooseFile(path: string) {
		const input = await this.page.waitForSelector('input[type="file"]');
		await (input as ElementHandle<HTMLInputElement>).uploadFile(path);
	}

	/** Taps a field and types over what's in it. */
	async typeInto(selector: string, text: string) {
		await this.tap(selector);
		await this.page.keyboard.type(text);
	}

	/** Types on in the field with the focus. */
	typeMore(text: string) {
		return this.page.keyboard.type(text);
	}

	/** The field with the focus: what's in it, and whether all of it can be seen. */
	readFocusedField() {
		return this.page.evaluate(() => {
			const field = document.activeElement as HTMLInputElement;
			const { left, top, width, height, bottom } = field.getBoundingClientRect();
			return {
				name: field.name || field.getAttribute('inputmode'),
				value: field.value,
				isInView:
					top >= 0 &&
					bottom <= innerHeight &&
					document.elementFromPoint(left + width / 2, top + height / 2) === field
			};
		});
	}

	/** The kind of element with the focus, and its accessible label. */
	readFocused() {
		return this.page.evaluate(() => {
			const focused = document.activeElement!;
			return {
				tag: focused.tagName.toLowerCase(),
				label: focused.getAttribute('aria-label')
			};
		});
	}

	/** Gives the browser time to act on a change of layout. */
	waitForTwoFrames() {
		return this.page.evaluate(
			() =>
				new Promise<void>((done) =>
					requestAnimationFrame(() => requestAnimationFrame(() => done()))
				)
		);
	}

	/** What the first match says, or null if there's none. */
	readText(selector: string) {
		return this.page.evaluate(
			(selector) => document.querySelector(selector)?.textContent.trim() ?? null,
			selector
		);
	}

	/** Puts a control at the foot of the screen, behind anything that stays there, and focuses it. */
	async focusAtFoot(selector: string) {
		const control = await this.waitToSee(selector);
		await control!.evaluate((element) => {
			element.scrollIntoView({ block: 'end' });
			(element as HTMLElement).focus({ preventScroll: true });
		});
	}

	/** How far the top of an element is from the top of the screen, in pixels. */
	readTop(selector: string) {
		return this.page.$eval(selector, (element) => element.getBoundingClientRect().top);
	}

	/** Words and controls that lie across the middle of the screen, where a folding phone folds. */
	findAcrossFold() {
		return this.page.evaluate(() => {
			const fold = innerWidth / 2;
			const crosses = ({ left, right, width }: DOMRect) =>
				width >= 2 && left < fold - 0.5 && right > fold + 0.5;
			const found: string[] = [];
			const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
			while (texts.nextNode()) {
				const text = texts.currentNode;
				if (!text.textContent!.trim()) continue;
				if (text.parentElement!.closest('.visually-hidden, #svelte-announcer')) continue;
				const words = document.createRange();
				words.selectNodeContents(text);
				if ([...words.getClientRects()].some((box) => crosses(box as DOMRect))) {
					found.push(text.textContent!.trim());
				}
			}
			for (const control of document.querySelectorAll('a, button, input')) {
				if (crosses(control.getBoundingClientRect())) found.push(control.textContent.trim());
			}
			return found;
		});
	}

	/** Scrolls to the top or the foot of the page, and of each half of a folding phone. */
	scrollToEnd(end: 'top' | 'foot') {
		return this.page.evaluate((end) => {
			for (const scrolled of [window, ...document.querySelectorAll('.pane')]) {
				scrolled.scrollTo(0, end === 'top' ? 0 : 100_000);
			}
		}, end);
	}

	/** Not something a person can do. Puts hidden text at the foot of each half of a folding phone. */
	addHiddenTextAtFootOfPanes() {
		return this.page.$$eval('.pane', (panes) => {
			for (const pane of panes) {
				const text = document.createElement('span');
				text.className = 'visually-hidden';
				text.textContent = 'Hidden text';
				// Directly in the pane, a flex column, it would sit at the top.
				pane.lastElementChild!.append(text);
			}
		});
	}

	/** Whether all of the first match can be seen, with nothing drawn over it. */
	isInView(selector: string) {
		return this.page.$eval(selector, (element) => {
			const { left, top, right, bottom } = element.getBoundingClientRect();
			const isUncovered = [top + 1, bottom - 1].every((down) =>
				element.contains(document.elementFromPoint((left + right) / 2, down))
			);
			return top >= 0 && bottom <= innerHeight && isUncovered;
		});
	}

	/** Swaps the exercise on the screen for another, for this workout. */
	async swapExercise(name: string) {
		await this.tapButton('Swap exercise');
		await this.pickExercise(name);
	}

	/** Picks an exercise in the panel that's open. */
	async pickExercise(name: string) {
		await this.typeInto('dialog[open] input[type="search"]', name);
		await this.tap(`dialog[open] li button::-p-text(${name})`);
	}

	/**
	 * Where a finger would go to tap this button, scrolling from the top only as far as it takes to
	 * show it. Fails if something covers that point.
	 */
	async pickTapPoint(name: string) {
		const button = await this.waitToSee(`::-p-aria([name="${name}"][role="button"])`);
		await this.scrollToTop();
		await button!.evaluate((element) => element.scrollIntoView({ block: 'nearest' }));
		const point = await button!.evaluate((element) => {
			const { left, top, width, height } = element.getBoundingClientRect();
			const [x, y] = [left + width / 2, top + height / 2];
			return element.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
		});
		if (!point) throw new Error(`Something covers ${name}`);
		return point;
	}

	/**
	 * The controls on the workout screen that end up behind its bottom bar when they're scrolled only
	 * as far as it takes to show them, as Tab and the keyboard do.
	 */
	async findControlsBehindBottomBar() {
		await this.scrollToTop();
		return this.page.$eval('.workout-screen > .bottom', (bar) => {
			const controls = bar.parentElement!.querySelectorAll(
				':scope > .part :is(input, button, summary)'
			);
			const shown = [...controls].filter((control) => control.checkVisibility());
			if (shown.length === 0) throw new Error('No controls above the bottom bar');
			const covered = shown.filter((control) => {
				control.scrollIntoView({ block: 'nearest' });
				return control.getBoundingClientRect().bottom > bar.getBoundingClientRect().top;
			});
			return covered.map((control) => control.getAttribute('aria-label') ?? control.textContent);
		});
	}

	/** Taps whatever is at this point now, as a finger that's already on its way would. */
	tapPoint({ x, y }: { x: number; y: number }) {
		return this.page.touchscreen.tap(x, y);
	}

	/** Waits until the line about unsent sets says this. */
	async seesUnsentLine(text: string) {
		await this.page.waitForFunction(
			(text) =>
				[...document.querySelectorAll('main [role="status"]')].some(
					(status) => status.textContent === text
				),
			{ timeout: WAIT.timeout },
			text
		);
	}

	/**
	 * Waits until nothing says that sets aren't sent. It looks for the words, because steppers and the
	 * timer have a status of their own that's often empty.
	 */
	async seesUnsentLineGo() {
		await this.page.waitForFunction(
			() =>
				[...document.querySelectorAll('main [role="status"]')].every(
					(status) => !status.textContent.includes('not sent yet')
				),
			{ timeout: WAIT.timeout }
		);
	}

	/** Where the first stepper that shows is, with the page at its top. */
	async readFirstStepperPlace() {
		await this.waitToSee('.workout-screen');
		await this.scrollToTop();
		return this.page.$$eval('.workout-screen .number', (steppers) => {
			// One behind "Change weight" is in the page but doesn't show.
			const first = steppers.find((stepper) => stepper.checkVisibility())!;
			const { left, top } = first.getBoundingClientRect();
			return { left, top };
		});
	}

	private scrollToTop() {
		return this.page.evaluate(() => {
			for (const scrolled of [window, ...document.querySelectorAll('.pane')]) {
				scrolled.scrollTo(0, 0);
			}
		});
	}

	/** Leaves a mark that a reload would wipe. */
	markPage() {
		return this.page.evaluate(() => void Object.assign(window, { isSamePage: true }));
	}

	isPageStillMarked() {
		return this.page.evaluate(() => 'isSamePage' in window);
	}

	/** The connection drops, and the phone notices. */
	async loseConnection(server: Server) {
		server.connection.goDown();
		await this.page.evaluate(() => void window.dispatchEvent(new Event('offline')));
		await this.sees("There's no connection.");
	}

	/** Whether the message at the top of the page can be read, with nothing drawn over it. */
	isUncovered(text: string) {
		return this.page.$eval(`::-p-text(${text})`, (message) => {
			const words = document.createRange();
			words.selectNodeContents(message);
			const { left, top, right, height } = words.getBoundingClientRect();
			return [left + 1, (left + right) / 2, right - 1].every((across) =>
				message.contains(document.elementFromPoint(across, top + height / 2))
			);
		});
	}

	async open(path: string) {
		await openPage(this.page, this.server.origin + path, () =>
			this.server.connection.requests.map(({ method, path }) => `${method} ${path}`)
		);
	}

	/**
	 * Switches to another app and back, as far as Ironaut can tell. It sends what's waiting, without
	 * reloading the page and cutting off a request that's on its way. Just after the connection returns,
	 * use `waitForReopening` first.
	 */
	async returnToApp() {
		await this.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
	}

	/**
	 * Runs `reconnect`, and waits until the app has opened its offline page again from the server, which
	 * it does by itself. Until then, a page opened by the test can hang, and a script in the page can be
	 * cut off.
	 */
	async waitForReopening(reconnect: () => unknown) {
		await this.markPage();
		await reconnect();
		await this.page.waitForFunction(() => !('isSamePage' in window), { timeout: WAIT.timeout });
	}

	readScreen() {
		return this.page.evaluate(() => document.body.innerText);
	}

	/** Waits until the server has every set. The screen alone could be read before it says otherwise. */
	hasNothingWaiting() {
		return vi.waitFor(async () => {
			const justLogged = await this.page.evaluate(() =>
				Object.keys(localStorage).filter((key) => key.startsWith('ironaut-workouts/'))
			);
			expect(justLogged).toEqual([]);
			expect(await this.readDatabase('ironaut-unsent', 'sets')).toEqual({});
			expect(await this.readScreen()).not.toMatch(/not sent yet|refused/);
		}, WAIT);
	}

	sees(text: string) {
		return vi.waitFor(async () => expect(await this.readScreen()).toContain(text), WAIT);
	}

	private async fill(field: string, text: string) {
		const input = await this.page.waitForSelector(`[name="${field}"]`, { visible: true });
		await input!.type(text);
	}

	private async waitToSee(selector: string) {
		try {
			return await this.page.waitForSelector(selector, { visible: true });
		} catch (error) {
			const screen = await describeScreen(this.page);
			throw new Error(`${selector} didn't show: ${error}\nOn the screen:\n${screen}`, {
				cause: error
			});
		}
	}

	/** Scrolls to the first match and taps it once it's still. Fails if something covers it. */
	async tap(selector: string) {
		const target = await this.waitToSee(selector);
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

	/** An attribute of the first match, or null if there's no match. */
	readAttribute(selector: string, attribute: string) {
		return this.page.evaluate(
			(selector, attribute) => document.querySelector(selector)?.getAttribute(attribute) ?? null,
			selector,
			attribute
		);
	}

	/** The names of the page's buttons that can be pressed now. */
	readUsableButtons() {
		return this.page.$$eval('main button:enabled', (buttons) =>
			buttons.map((button) => button.ariaLabel ?? button.textContent.trim())
		);
	}

	tapLink(name: string) {
		return this.tap(`main a::-p-text(${name})`);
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
		return this.page.$$eval('.proposal .changes > ul > li', (items) =>
			items.map((item) => item.textContent)
		);
	}

	async acceptProposal() {
		await this.tapButton('Accept change');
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

	/**
	 * Switches to one set at a time on the Workouts page, which adds a setup revision, and goes back to
	 * Today. `tapStart`, `continueWorkout`, `logSet` and the helpers built on them need that screen.
	 */
	async useOneSetScreen() {
		await this.open('/workouts');
		await this.tapButton('Switch to one set at a time');
		await this.sees('Switched the workout screen');
		const { revision } = await this.readCurrentSetup();
		await this.open('/');
		await this.sees('Next workout');
		await this.hasSavedSetup(revision);
	}

	/** Starts a workout from Today, and picks a weight for its first exercise, which has no history. */
	async startWorkout(dayName: string, startingWeight: string) {
		await this.open('/');
		await this.tapButton(`Start ${dayName}`);
		await this.giveStartingWeight(startingWeight);
	}

	/** Starts a workout from the Today screen that's already open. */
	async tapStart(dayName: string) {
		await this.tapButton(`Start ${dayName}`);
		await this.page.waitForSelector(PLACE_IN_WORKOUT);
	}

	/** Goes back to the workout in progress, from the Today screen that's already open. */
	async continueWorkout() {
		await this.tapLink('Continue workout');
		await this.page.waitForSelector(PLACE_IN_WORKOUT);
	}

	private async giveStartingWeight(startingWeight: string) {
		await this.sees('Starting weight');
		const input = await this.page.waitForSelector('main form input', { visible: true });
		await input!.type(startingWeight);
		await this.tapButton('Use this weight');
	}

	/** Logs the set on the screen with these reps, giving a starting weight if the app asks for one. */
	async logSet(startingWeightKg: number, fullReps: number): Promise<LoggedSet> {
		if ((await this.readScreen()).includes('Starting weight')) {
			await this.giveStartingWeight(String(startingWeightKg));
		}
		await this.tap(REPS_FIELD);
		const repsField = await this.page.waitForSelector(REPS_FIELD);
		await repsField!.evaluate((input) => (input as HTMLInputElement).select());
		await repsField!.type(String(fullReps));
		return this.saveSet();
	}

	/** Logs the set on the screen with the weight and reps that are already in it. */
	async saveSet(): Promise<LoggedSet> {
		const set = {
			exercise: await this.page.$eval('main h1', (heading) => heading.textContent),
			weightKg: Number(await this.readField(WEIGHT_FIELD)),
			fullReps: Number(await this.readReps())
		};

		const placeBefore = await this.readPlaceInWorkout();
		await this.tapButton('Done');
		await vi.waitFor(async () => {
			expect(await this.readPlaceInWorkout()).not.toBe(placeBefore);
			expect(await this.readScreen()).toMatch(/Set \d+ of \d+|Go to Today|Next workout/);
		}, WAIT);
		return set;
	}

	/** Logs every set that's left, which ends the workout, and goes on to Today. */
	async logRestOfWorkout(startingWeightKg: number, repsOfEachSet: (setIndex: number) => number) {
		const logged = await this.logSetsLeft(startingWeightKg, repsOfEachSet);
		await this.leaveFinishScreen();
		return logged;
	}

	/** As `logRestOfWorkout`, but stays on the screen that the last set leads to. */
	async logSetsLeft(startingWeightKg: number, repsOfEachSet: (setIndex: number) => number) {
		const logged: LoggedSet[] = [];
		while ((await this.readPlaceInWorkout()) !== null) {
			logged.push(await this.logSet(startingWeightKg, repsOfEachSet(logged.length)));
		}
		return logged;
	}

	/** Ends the workout with sets left, and goes on to Today. */
	async finishEarly() {
		await this.confirmFinish();
		await this.leaveFinishScreen();
	}

	/** Presses Finish, and says yes when it asks. */
	async confirmFinish() {
		await this.tapButton('Finish workout');
		await this.tap('dialog[open] ::-p-aria([name="Discard sets"][role="button"])');
		await this.hasSavedFinish();
	}

	/** Goes to Today from a finished workout. One with no set done has gone there by itself. */
	async leaveFinishScreen() {
		// The last set can have ended it, without anyone pressing Finish.
		await this.hasSavedFinish();
		// Only the Finish screen has a table. The page for a finished workout with nothing to show also says
		// "Go to Today", but only until Today opens.
		const isFinishScreen = async () => (await this.page.$('main table')) !== null;
		await vi.waitFor(async () => {
			if (!(await isFinishScreen())) expect(await this.readScreen()).toContain('Next workout');
		}, WAIT);
		if (await isFinishScreen()) await this.tapLink('Go to Today');
		await this.sees('Next workout');
	}

	/** The Finish screen's table, a row at a time, with its column headings first. */
	async readTable() {
		await this.waitToSee('main table');
		return this.page.$$eval('main table tr', (rows) =>
			rows.map((row) =>
				[...row.querySelectorAll('th, td')].map((cell) =>
					cell.textContent.trim().replace(/\s+/g, ' ')
				)
			)
		);
	}

	/** How far down the page is scrolled. */
	readScrollTop() {
		return this.page.evaluate(() => window.scrollY);
	}

	/** What the buttons and links drawn as the coral main button say. */
	readMainButtons() {
		return this.page.$$eval('.button.filled', (buttons) =>
			buttons
				.filter((button) => button.checkVisibility())
				.map((button) => button.textContent.trim())
		);
	}

	/** Null when no set is on the screen. */
	private readPlaceInWorkout() {
		return this.page.evaluate(
			(selector) => document.querySelector(selector)?.textContent ?? null,
			PLACE_IN_WORKOUT
		);
	}

	readWeight() {
		return this.readField(WEIGHT_FIELD);
	}

	readReps() {
		return this.readField(REPS_FIELD);
	}

	private async readField(selector: string) {
		const field = await this.page.waitForSelector(selector);
		return field!.evaluate((input) => (input as HTMLInputElement).value);
	}

	/** The first line of each part of the workout screen, from top to bottom, and its height. */
	readWorkoutLayout() {
		return this.page.$$eval('.workout-screen .part', (parts) =>
			parts
				.map((part) => ({
					firstLine: (part as HTMLElement).innerText.trim().split('\n')[0],
					height: part.getBoundingClientRect().height
				}))
				.filter(({ height }) => height > 0)
		);
	}

	/** Every workout the server has, with exercises by name. It asks the API as the person's browser. */
	async readWorkoutsOnServer() {
		const { sessions } = await this.page.evaluate(async () => {
			const reply = await fetch('/api/v1/sessions?from=0000-01-01&to=9999-12-31');
			return (await reply.json()) as { sessions: SessionWithSets[] };
		});
		return sessions.map(({ setupDay, sets }) => ({
			setupDay,
			setupRevisions: [...new Set(sets.map(({ setupRevision }) => setupRevision))],
			setIds: sets.map(({ id }) => id),
			sets: sets.map(({ exercise, weightKg, fullReps }): LoggedSet => ({
				exercise: findExercise(exercise)?.name ?? exercise,
				weightKg,
				fullReps
			}))
		}));
	}

	/** Every set the server has, oldest workout first, with exercises by name. */
	async readSetsOnServer() {
		const { sessions } = await this.page.evaluate(async () => {
			const reply = await fetch('/api/v1/sessions?from=0000-01-01&to=9999-12-31');
			return (await reply.json()) as { sessions: SessionWithSets[] };
		});
		return sessions.flatMap(({ sets }) =>
			sets.map(({ id, exercise, weightKg, fullReps, isWarmup }) => ({
				id,
				exercise: findExercise(exercise)?.name ?? exercise,
				weightKg,
				fullReps,
				isWarmup
			}))
		);
	}

	/** Waits until this phone could open the app with no connection. No screen says when that is. */
	async canWorkOffline() {
		await vi.waitFor(async () => {
			const isControlled = await this.page.evaluate(
				() => navigator.serviceWorker.controller !== null
			);
			expect(isControlled).toBe(true);
			expect(await this.readSavedData()).toBeDefined();
		}, WAIT);
	}

	/** Waits until the phone has downloaded this revision and found that it's broken. */
	async hasReceivedBrokenSetup(revision: number) {
		await vi.waitFor(async () => {
			expect(await this.readSavedData()).toMatchObject({
				data: { brokenSetupRevision: revision }
			});
		}, WAIT);
	}

	/**
	 * Waits until the phone has saved the workout's rest with this length, or with no rest if null.
	 * The screen changes before the save ends, so a reload straight after a press could undo it.
	 */
	async hasSavedRest(lengthSeconds: number | null) {
		await vi.waitFor(async () => {
			const saved = await this.readPrivateData();
			const workout = saved['workout-in-progress'] as
				{ rest?: { lengthSeconds: number } } | undefined;
			expect(workout).toBeDefined();
			expect(workout!.rest?.lengthSeconds ?? null).toBe(lengthSeconds);
		}, WAIT);
	}

	/**
	 * Waits until the phone has saved the workout's exercises in this order, by exercise ID.
	 * The screen changes before the save ends, so a reload straight after a move could undo it.
	 */
	async hasSavedExerciseOrder(exerciseIds: string[]) {
		await vi.waitFor(async () => {
			const saved = await this.readPrivateData();
			const workout = saved['workout-in-progress'] as
				{ exercises: { exercise: string }[] } | undefined;
			expect(workout?.exercises.map(({ exercise }) => exercise)).toEqual(exerciseIds);
		}, WAIT);
	}

	/** Waits until the phone has saved that the workout is over. A reload before that brings it back. */
	private hasSavedFinish() {
		return vi.waitFor(async () => {
			expect(await this.readPrivateData()).not.toHaveProperty('workout-in-progress');
		}, WAIT);
	}

	/** Waits until the phone has saved this revision of the setup, which it uses with no connection. */
	hasSavedSetup(revision: number) {
		return vi.waitFor(async () => {
			expect(await this.readPrivateData()).toMatchObject({ 'last-working-setup': { revision } });
		}, WAIT);
	}

	/** Waits until the phone has saved this name, typed for the one workout that can be added. */
	hasSavedTypedName(typedName: string) {
		return vi.waitFor(async () => {
			expect(await this.readSavedOffers()).toMatchObject([{ typedName }]);
		}, WAIT);
	}

	/** Waits until the phone has saved that no finished workout can be added to the setup any more. */
	hasNoSavedOffers() {
		return vi.waitFor(async () => expect(await this.readSavedOffers()).toEqual([]), WAIT);
	}

	private async readSavedOffers() {
		const entries = Object.entries(await this.readPrivateData());
		return entries.filter(([key]) => key.startsWith('offers/')).map(([, offer]) => offer);
	}

	private async readSavedData() {
		return (await this.readPrivateData())['saved-data'];
	}

	private readPrivateData() {
		return this.readDatabase('ironaut-private', 'private');
	}

	/** Everything in one of the app's databases on the phone, by key. Empty if it isn't there yet. */
	private readDatabase(name: string, storeName: string) {
		return this.page.evaluate(
			(name, storeName) =>
				new Promise<Record<string, unknown>>((done) => {
					const opening = indexedDB.open(name);
					// The app has to be the one that makes it.
					opening.onupgradeneeded = () => opening.transaction!.abort();
					opening.onerror = () => done({});
					opening.onsuccess = () => {
						const store = opening.result.transaction(storeName).objectStore(storeName);
						const keys = store.getAllKeys();
						const values = store.getAll();
						store.transaction.oncomplete = () => {
							opening.result.close();
							done(
								Object.fromEntries(
									keys.result.map((key, index) => [String(key), values.result[index]])
								)
							);
						};
					};
				}),
			name,
			storeName
		);
	}

	/** Uploads a setup file, which leaves its proposal waiting. */
	async importSetup(path: string) {
		await this.open('/setups');
		const input = await this.page.waitForSelector('input#setup-file');
		await input!.uploadFile(path);
		await this.tapButton('Import setup');
		await this.sees('Keep as is');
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

	/** The setup in effect, and its revision. It asks the API as the person's browser. */
	readCurrentSetup() {
		return this.page.evaluate(async () => {
			const reply = await fetch('/api/v1/setups/current');
			return (await reply.json()) as { revision: number; setup: Setup };
		});
	}

	/** Presses the browser's back button. */
	goBack() {
		return this.page.evaluate(() => history.back());
	}

	/** Moves the focus to a button without pressing it, as Tab would. */
	async focusButton(name: string) {
		const button = await this.waitToSee(`::-p-aria([name="${name}"][role="button"])`);
		await button!.focus();
	}

	/** Whether the first match takes the focus. */
	async canFocus(selector: string) {
		const target = await this.waitToSee(selector);
		return target!.evaluate((element) => {
			(element as HTMLElement).focus();
			return document.activeElement === element;
		});
	}

	pressKey(key: 'Enter' | 'Space') {
		return this.page.keyboard.press(key);
	}

	/** The name of what has the focus. */
	readFocusedName() {
		return this.page.evaluate(() => {
			const focused = document.activeElement!;
			return focused.getAttribute('aria-label') ?? focused.textContent.trim();
		});
	}

	/** The name and description that Chrome gives a screen reader for what has the focus. */
	async readFocusedForScreenReader() {
		const devtools = await this.page.createCDPSession();
		try {
			const { result } = await devtools.send('Runtime.evaluate', {
				expression: 'document.activeElement'
			});
			const { nodes } = await devtools.send('Accessibility.getPartialAXTree', {
				objectId: result.objectId,
				fetchRelatives: false
			});
			const [focused] = nodes;
			return {
				name: String(focused.name?.value ?? ''),
				description: String(focused.description?.value ?? '')
			};
		} finally {
			await devtools.detach();
		}
	}

	/** Whether a screen reader can find a button with this name. */
	async isNamedButton(name: string) {
		return (await this.page.$(`::-p-aria([name="${name}"][role="button"])`)) !== null;
	}

	/** What each element matching the selector says. */
	readTexts(selector: string) {
		return this.page.$$eval(selector, (elements) =>
			elements.map((element) => element.textContent.trim())
		);
	}

	/** Whether the first match is drawn. False if there's none. */
	isShown(selector: string) {
		return this.page.evaluate(
			(selector) => document.querySelector(selector)?.checkVisibility() ?? false,
			selector
		);
	}

	/** Where the first match is drawn, and how big it is. */
	readBox(selector: string) {
		return this.page.$eval(selector, (element) => {
			const { top, right, bottom, left, width, height } = element.getBoundingClientRect();
			return { top, right, bottom, left, width, height };
		});
	}

	/** Makes the screen an ordinary phone's or desktop's of this size. */
	async resize(width: number, height: number) {
		await this.page.setViewport({ ...PHONE, width, height });
	}

	/** The exercises on the one-page workout screen, in order. */
	readExerciseNames() {
		return this.page.$$eval('section.exercise h2', (headings) =>
			headings.map((heading) => heading.textContent)
		);
	}

	/** What's in the field with this name. */
	readNamedField(name: string) {
		return this.readField(`::-p-aria([name="${name}"][role="textbox"])`);
	}

	/** Types over what's in the field with this name. */
	async retype(name: string, text: string) {
		const selector = `::-p-aria([name="${name}"][role="textbox"])`;
		await this.tap(selector);
		const field = await this.waitToSee(selector);
		await field!.evaluate((input) => (input as HTMLInputElement).select());
		await this.page.keyboard.press('Backspace');
		await this.page.keyboard.type(text);
	}

	/** Whether the button with this name can be pressed. */
	async canPress(name: string) {
		const button = await this.waitToSee(`::-p-aria([name="${name}"][role="button"])`);
		return button!.evaluate((element) => !(element as HTMLButtonElement).disabled);
	}

	/**
	 * Runs `action`, answering anything the browser asks meanwhile. Returns what it asked: nothing if
	 * it didn't. The browser words the question about closing the page itself, so that one is empty.
	 */
	async answerQuestions(stay: boolean, action: () => Promise<unknown>) {
		const questions: string[] = [];
		const answer = (dialog: Dialog) => {
			questions.push(dialog.message());
			void (stay ? dialog.dismiss() : dialog.accept());
		};
		this.page.on('dialog', answer);
		try {
			await action();
			// The back button's question comes after the script that pressed it has returned.
			await new Promise((done) => setTimeout(done, 500));
		} finally {
			this.page.off('dialog', answer);
		}
		return questions;
	}

	/** Tries to close the page. A question about unsaved changes can stop it. */
	closePage() {
		return this.page.close({ runBeforeUnload: true });
	}

	/** Does something in a second tab of the same browser, then comes back to this one. */
	async inAnotherTab(action: () => Promise<unknown>) {
		const first = this.page;
		this.page = await this.browser.newPage();
		await this.page.setViewport(PHONE);
		try {
			await action();
		} finally {
			await this.page.close();
			this.page = first;
			await first.bringToFront();
		}
	}

	/** Closes the whole browser, as when a phone closes the app. */
	async closeApp() {
		await this.browser.close();
	}

	async reopenApp() {
		const { browser, page } = await openPhone(this.profileFolder, this.downloadFolder);
		this.browser = browser;
		this.page = page;
		await this.open('/');
	}

	async close() {
		await this.browser.close();
		rmSync(this.profileFolder, { recursive: true, force: true });
		rmSync(this.downloadFolder, { recursive: true, force: true });
	}
}
