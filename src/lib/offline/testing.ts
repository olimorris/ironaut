/** Runs built copies of the app behind a proxy the tests control, and opens them in Chrome. */
import { spawn, type ChildProcess } from 'node:child_process';
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { createServer, request, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer, { type Browser, type BrowserContext, type Page } from 'puppeteer-core';
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';
import { LOGGED_BY_HEADER } from './format.ts';
import { addAccount, PASSWORD } from '#lib/server/auth/testing.ts';
import { openDatabase, type Db } from '#lib/server/db/index.ts';
import { sessions, setupRevisions, workoutSessions } from '#lib/server/db/schema.ts';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
import { readHistory } from '#lib/server/history/index.ts';
import type { SetupRevision } from '#lib/workout/storage.ts';
import type { UnsentSet } from './queue.ts';
import type { Owner } from './store.ts';
import { openPage } from '../../../tests/e2e/page-errors.ts';
import { runBuild } from '../../../tests/e2e/run-build.ts';

/**
 * Only a real browser has a service worker, and only a build has the list of files it keeps.
 * These tests are in a few files because Vitest runs files at the same time.
 */

const CHROME = [
	process.env.CHROME_PATH,
	'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
	'/usr/bin/google-chrome'
].find((path) => path && existsSync(path));

type SourceChange = [file: string, from: string, to: string];

/** Builds a copy of the repo, so the repo's own build is left alone. Returns its folder. */
export function buildCopy(changes: SourceChange[] = []): string {
	const folder = mkdtempSync(join(tmpdir(), 'ironaut-offline-'));
	const names = ['src', 'static', 'drizzle', 'package.json', 'tsconfig.json', 'vite.config.ts'];
	for (const name of names) cpSync(name, join(folder, name), { recursive: true });
	symlinkSync(resolve('node_modules'), join(folder, 'node_modules'));

	for (const [file, from, to] of changes) {
		const before = readFileSync(join(folder, file), 'utf8');
		if (!before.includes(from)) throw new Error(`${file} has no "${from}"`);
		writeFileSync(join(folder, file), before.replaceAll(from, to));
	}

	runBuild(folder);
	return folder;
}

const environment = () => ({ ...process.env, NODE_ENV: 'production', VITEST: undefined });

const portOf = (server: Server) => (server.address() as AddressInfo).port;

/** What Chrome gets: the app, nothing at all, no answer, or an error from a proxy. */
type Mode = 'up' | 'stopped' | 'silent' | number;

/** Stands between Chrome and the app, at one address whichever version is running. */
export class Site {
	/** Every request that reached here, such as `GET /settings`. */
	requests: string[] = [];
	/** Whose changes get no further than a proxy's error, while everything else works. */
	blockedSender: number | null = null;
	private mode: Mode = 'up';
	private app?: ChildProcess;
	private appPort = 0;
	private port = 0;
	private sockets = new Set<Socket>();
	private held: { path: string; arrived: () => void; released: Promise<void> }[] = [];
	private server = createServer((incoming, reply) => {
		this.requests.push(`${incoming.method} ${incoming.url}`);
		if (this.mode === 'silent') return;
		if (typeof this.mode === 'number') {
			reply.writeHead(this.mode, { 'content-type': 'text/html' }).end('<h1>Bad gateway</h1>');
			return;
		}
		const { method, url, headers } = incoming;
		if (this.blockedSender !== null && headers[LOGGED_BY_HEADER] === String(this.blockedSender)) {
			reply.writeHead(503, { 'content-type': 'text/html' }).end('<h1>Unavailable</h1>');
			return;
		}
		const onwards = request({ port: this.appPort, method, path: url, headers }, async (answer) => {
			const pathname = url!.split('?')[0];
			const index = this.held.findIndex(({ path }) => path === url || path === pathname);
			if (index >= 0) {
				const [hold] = this.held.splice(index, 1);
				hold.arrived();
				await hold.released;
			}
			reply.writeHead(answer.statusCode!, answer.headers);
			answer.pipe(reply);
		});
		onwards.on('error', () => (reply as ServerResponse).destroy());
		incoming.pipe(onwards);
	});

	constructor(private database: string) {
		this.server.on('connection', (socket) => {
			this.sockets.add(socket);
			socket.on('close', () => this.sockets.delete(socket));
		});
	}

	get origin() {
		return `http://localhost:${this.port}`;
	}

	async listen() {
		await new Promise<void>((done) => this.server.listen(this.port, done));
		this.port = portOf(this.server);
	}

	async set(mode: Mode) {
		if (this.mode === 'stopped' && mode !== 'stopped') await this.listen();
		if (mode === 'stopped' && this.mode !== 'stopped') this.server.close();
		this.mode = mode;
		for (const socket of this.sockets) socket.destroy();
	}

	/** Holds back the app's next answer to a path, with this query or any, once it has made it. */
	hold(path: string) {
		let arrived = () => {};
		let release = () => {};
		const answered = new Promise<void>((done) => (arrived = done));
		this.held.push({ path, arrived, released: new Promise((done) => (release = done)) });
		return { answered, release };
	}

	/** Runs a built copy, in place of the one that's running. */
	async run(folder: string) {
		await this.stopApp();
		const probe = createServer();
		await new Promise<void>((done) => probe.listen(0, done));
		this.appPort = portOf(probe);
		await new Promise((done) => probe.close(done));

		const backups = join(this.database, '../backups');
		mkdirSync(backups, { recursive: true });
		let output = '';
		this.app = spawn(process.execPath, ['build'], {
			cwd: folder,
			env: {
				...environment(),
				PORT: String(this.appPort),
				ORIGIN: this.origin,
				DATABASE_PATH: this.database,
				BACKUPS_PATH: backups
			}
		});
		this.app.stdout!.on('data', (data) => (output += data));
		this.app.stderr!.on('data', (data) => (output += data));
		await vi.waitFor(
			() => {
				if (!output.includes('Listening on')) throw new Error(`Not started: ${output}`);
			},
			{ timeout: 20_000 }
		);
	}

	private async stopApp() {
		if (!this.app) return;
		const stopped = new Promise((done) => this.app!.on('exit', done));
		this.app.kill('SIGKILL');
		await stopped;
	}

	async close() {
		await this.stopApp();
		for (const socket of this.sockets) socket.destroy();
		this.server.close();
	}
}

/** A Chrome of our own. Without a folder for its profile, it has a new one that's deleted when it closes. */
export function openChrome(userDataDir?: string): Promise<Browser> {
	if (!CHROME) throw new Error('These tests need Google Chrome. Set CHROME_PATH to where it is.');
	return puppeteer.launch({ executablePath: CHROME, headless: true, userDataDir });
}

export const removeFolder = (folder: string) => rmSync(folder, { recursive: true, force: true });

const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true };
/** Long enough on a machine busy with other work. */
export const SOON = { timeout: 20_000, interval: 50 };

let context: BrowserContext;

export let db: Db;
export let site: Site;
export let chrome: Browser;
/** The page the helpers below use. `reopen` replaces it. */
export let page: Page;
export let ann: number;
export let bob: number;

/** Gives each test a new browser profile, and an install where Ann and Bob have no history. */
export function startApp(changes?: SourceChange[]) {
	let data: string;
	let folder: string;

	beforeAll(async () => {
		data = mkdtempSync(join(tmpdir(), 'ironaut-data-'));
		folder = buildCopy(changes);
		const database = join(data, 'test.db');
		db = openDatabase(database);
		ann = (await addAccount(db, 'Ann')).id;
		bob = (await addAccount(db, 'Bob')).id;
		// The helpers here work on the screen that shows one set at a time.
		const screens = { ...defaultSetup.screens, workoutStyle: 'one-set' as const };
		const setup = { ...defaultSetup, screens };
		for (const userId of [ann, bob]) {
			db.insert(setupRevisions).values({ userId, revision: 1, setup }).run();
		}
		site = new Site(database);
		await site.listen();
		await site.run(folder);
		chrome = await openChrome();
	});

	afterAll(async () => {
		await chrome?.close();
		await site?.close();
		db?.$client.close();
		for (const made of [data, folder]) if (made) removeFolder(made);
	});

	beforeEach(async () => {
		// Their sets go with them.
		db.delete(workoutSessions).run();
		db.delete(sessions).run();
		site.requests = [];
		site.blockedSender = null;
		context = await chrome.createBrowserContext();
		page = await newPage();
	});

	afterEach(async () => {
		await site.set('up');
		await context.close();
	});
}

export async function newPage() {
	const page = await context.newPage();
	await page.setViewport(PHONE);
	return page;
}

/** Runs `work` with the helpers using another page. */
export async function inPage(other: Page, work: () => Promise<unknown>) {
	const usual = page;
	page = other;
	await work();
	page = usual;
}

/** Opens a page and waits for its script, so that forms and buttons work. */
export async function open(path = '/') {
	await openPage(page, site.origin + path, () => site.requests);
}

export const text = () => page.evaluate(() => document.body.innerText);
/** Waits for something to show. */
export const see = (words: string) =>
	vi.waitFor(async () => expect(await text()).toContain(words), SOON);
/** The title that the open page shows. */
export const heading = () => page.$eval('main h1', (element) => element.textContent);
export const seeGone = (words: string) =>
	vi.waitFor(async () => expect(await text()).not.toContain(words), SOON);

/** Clicks what matches, however often the page draws it again meanwhile. */
export const press = async (selector: string) => {
	for (;;) {
		const element = await page.waitForSelector(selector);
		// Clicking one that has left the page does nothing, and says nothing.
		const isClicked = await element!.evaluate((element) => {
			if (element.isConnected) (element as HTMLElement).click();
			return element.isConnected;
		});
		if (isClicked) return;
	}
};
/** Clicks the button or link with this name. */
export const pressNamed = (name: string) => press(`::-p-aria([name="${name}"])`);

export async function signIn(username = 'Ann') {
	await open('/sign-in');
	await page.type('input[name="login"]', username);
	await page.type('input[name="password"]', PASSWORD);
	await press('form button[type="submit"]');
	await see('Next workout');
}

/** Signs in, and waits until the app can be opened offline. */
export async function use(username = 'Ann') {
	await signIn(username);
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
		if (navigator.serviceWorker.controller) return;
		await new Promise((done) =>
			navigator.serviceWorker.addEventListener('controllerchange', done, { once: true })
		);
	});
	await vi.waitFor(async () => {
		const { owner, privateKeys } = await onDevice();
		expect(owner?.account).toBe(String(username === 'Ann' ? ann : bob));
		expect(privateKeys).toContain('saved-data');
	}, SOON);
}

export async function signOut() {
	await open('/');
	await press('form[action="?/signOut"] button');
	await page.waitForSelector('input[name="login"]');
}

/** Starts the first workout, with its first exercise at 60 kg. */
export async function startWorkout() {
	await open('/');
	await pressNamed('Start Push');
	await page.waitForSelector('main input');
	await page.type('main input', '60');
	await pressNamed('Use this weight');
	await see('Set 1 of 3');
}

/** Logs the current set, and waits for the next one. */
export async function logSet(nextSet: string) {
	await pressNamed('Done');
	await see(nextSet);
}

/**
 * Waits until the device knows that the server has every set this person logged. The server has a set
 * slightly before that, and stopping it then would leave the set marked as not sent.
 */
export const allConfirmed = (userId: number) =>
	vi.waitFor(async () => {
		const { privateKeys, unsentSets } = await onDevice();
		expect(privateKeys.join()).toContain('sets/');
		expect(unsentSets.filter(({ account }) => account === String(userId))).toEqual([]);
	}, SOON);

/**
 * Signs Ann in, and logs one set that reaches the server and one that doesn't. Nothing more of hers is
 * sent until `site.blockedSender` is null, or it would go as soon as a page opened.
 */
export async function logSentAndUnsentSets() {
	await use('Ann');
	await startWorkout();
	await logSet('Set 2 of 3');
	await allConfirmed(ann);
	site.blockedSender = ann;
	await logSet('Set 3 of 3');
	// By then it has been noted on the device that the server may have it, and nothing changes it again.
	await vi.waitFor(async () => {
		expect((await onDevice()).unsentSets).toMatchObject([{ mayBeOnServer: true }]);
	}, SOON);
}

/** Types over the weight of the set that's being done. */
export async function changeWeight(weight: string) {
	await page.$eval(
		'main input',
		(element, weight) => {
			const input = element as HTMLInputElement;
			input.value = weight;
			input.dispatchEvent(new Event('input', { bubbles: true }));
			input.dispatchEvent(new Event('change', { bubbles: true }));
		},
		weight
	);
}

/** Tells a page that someone came back to it. Two can be in front, as in windows side by side. */
export const comeToFront = (tab = page) =>
	tab.evaluate(() => {
		Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
		document.dispatchEvent(new Event('visibilitychange'));
	});

/** Closes the app and opens it again, as if from the home screen. */
export async function reopen(path = '/') {
	const old = page;
	page = await newPage();
	await old.close();
	await open(path);
}

/** Everything about workouts on the device. */
export const onDevice = (from = page) =>
	from.evaluate(async () => {
		const readAll = (name: string, storeName: string, keyPath?: string) =>
			new Promise<{ keys: string[]; values: unknown[] }>((done, failed) => {
				const opening = indexedDB.open(name, 1);
				opening.onerror = () => failed(opening.error);
				opening.onupgradeneeded = () =>
					opening.result.createObjectStore(storeName, keyPath ? { keyPath } : undefined);
				opening.onsuccess = () => {
					const store = opening.result.transaction(storeName).objectStore(storeName);
					const [keys, values] = [store.getAllKeys(), store.getAll()];
					store.transaction.oncomplete = () => {
						opening.result.close();
						done({ keys: keys.result.map(String), values: values.result });
					};
				};
			});
		const kept = await readAll('ironaut-private', 'private');
		const unsent = await readAll('ironaut-unsent', 'sets', 'id');
		const setup = kept.values[kept.keys.indexOf('last-working-setup')] as SetupRevision | undefined;
		return {
			workingRevision: setup?.revision,
			owner: kept.values[kept.keys.indexOf('owner')] as Owner | undefined,
			privateKeys: kept.keys.filter((key) => key !== 'owner'),
			unsentSets: unsent.values as UnsentSet[],
			localKeys: Object.keys(localStorage).filter((key) => key.startsWith('ironaut-workouts/'))
		};
	});

/** From now on, this page's reads and writes of IndexedDB wait until `releaseStorage`. */
export const holdStorage = () =>
	page.evaluate(() => {
		const released = new Promise<void>((done) => {
			Object.assign(window, { releaseStorage: done });
		});
		const { set } = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'onsuccess')!;
		Object.defineProperty(IDBOpenDBRequest.prototype, 'onsuccess', {
			set(this: IDBOpenDBRequest, listener: (event: Event) => void) {
				set!.call(this, (event: Event) => void released.then(() => listener.call(this, event)));
			}
		});
	});

/** Does nothing if the page that was held has gone, along with what it hadn't saved. */
export const releaseStorage = () =>
	page.evaluate(() => (window as unknown as { releaseStorage?: () => void }).releaseStorage?.());

/** Waits until nothing private is on the device. Sets that weren't sent aren't counted. */
export const nothingPrivateLeft = () =>
	vi.waitFor(async () => {
		const { privateKeys, localKeys } = await onDevice();
		expect([...privateKeys, ...localKeys]).toEqual([]);
	}, SOON);

/** Changes whose device it is, as the service worker does when another tab signs out or in. */
export const changeOwner = (change: Partial<Owner>, { keepsData }: { keepsData: boolean }) =>
	page.evaluate(
		async (change, keepsData) => {
			await new Promise<void>((done, failed) => {
				const opening = indexedDB.open('ironaut-private', 1);
				opening.onerror = () => failed(opening.error);
				opening.onsuccess = () => {
					const transaction = opening.result.transaction('private', 'readwrite');
					const store = transaction.objectStore('private');
					const reading = store.get('owner');
					reading.onsuccess = () => {
						if (!keepsData) store.clear();
						store.put({ ...reading.result, ...change }, 'owner');
					};
					transaction.onabort = () => failed(transaction.error);
					transaction.oncomplete = () => {
						opening.result.close();
						done();
					};
				};
			});
			const channel = new BroadcastChannel('ironaut-device-data');
			channel.postMessage({});
			channel.close();
		},
		change,
		keepsData
	);

export const setsOnServer = (userId: number) =>
	readHistory(db, userId, { from: '0000-01-01', to: '9999-12-31' }).flatMap(({ sets }) => sets);

/** Puts someone else's session in this browser, without anyone signing out. */
export async function takeSessionOf(username: string) {
	const theirs = await chrome.createBrowserContext();
	await inPage(await theirs.newPage(), () => signIn(username));
	const cookies = await theirs.cookies();
	await theirs.close();
	await context.setCookie(...cookies);
}
