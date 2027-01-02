import { expect, test, vi } from 'vitest';
import { setupRevisions } from '#lib/server/db/schema.ts';
import { defaultSetup, heavyDutyExampleSetup } from '#lib/setup/index.ts';
import {
	ann,
	bob,
	db,
	heading,
	logSet,
	onDevice,
	open,
	page,
	press,
	pressNamed,
	reopen,
	see,
	seeGone,
	setsOnServer,
	signIn,
	signOut,
	site,
	SOON,
	startApp,
	startWorkout,
	takeSessionOf,
	text,
	use
} from './testing.ts';
import type { Owner } from './store.ts';

/** Starting and finishing workouts without a connection, from what was downloaded earlier. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
startApp();

/** Logs every set that's left, giving a starting weight whenever the app asks for one. */
async function logEverySet() {
	let setCount = 0;
	for (;;) {
		await vi.waitFor(async () => expect(await text()).toMatch(/Set \d+ of \d+|Go to Today/), SOON);
		// The last set leads to the Finish screen.
		if ((await text()).includes('Go to Today')) break;
		if ((await text()).includes('Starting weight')) {
			await page.type('main input', '40');
			await pressNamed('Use this weight');
			await page.waitForSelector('::-p-aria([name="Done"])');
		}
		const before = await page.$eval('main [aria-live="polite"]', (element) => element.textContent);
		await pressNamed('Done');
		setCount++;
		await vi.waitFor(async () => {
			const now = await page.evaluate(
				() => document.querySelector('main [aria-live="polite"]')?.textContent
			);
			expect(now).not.toBe(before);
		}, SOON);
	}
	await pressNamed('Go to Today');
	await see('Next workout');
	return setCount;
}

const setCountOf = (day: string) =>
	defaultSetup.programme.days[day].exercises.reduce((sum, { sets }) => sum + sets, 0);

test('after being opened online once, whole workouts can be done offline', async () => {
	await use();
	await site.set('stopped');
	await reopen();
	await pressNamed('Start Push');
	await see('Starting weight (kg)');
	expect(await logEverySet()).toBe(setCountOf('push'));

	// The next day comes from sets that are only on this device.
	await reopen();
	await see(`${setCountOf('push')} sets not sent yet`);
	await pressNamed('Start Pull');
	await see('Starting weight (kg)');
	await reopen('/workout');
	expect(await logEverySet()).toBe(setCountOf('pull'));
	await see('Start Legs');

	const { unsentSets } = await onDevice();
	expect(unsentSets).toHaveLength(setCountOf('push') + setCountOf('pull'));
	expect(setsOnServer(ann)).toEqual([]);
});

test('undo, swap and finishing early work in a workout started offline', async () => {
	await use();
	await site.set('stopped');
	await reopen();
	await startWorkout();
	await logSet('Set 2 of 3');
	await pressNamed('Undo last set');
	await see('Set 1 of 3');

	await pressNamed('Swap exercise');
	await page.waitForSelector('dialog[open] input');
	await page.type('dialog[open] input', 'machine chest press');
	await press('dialog[open] li button::-p-text(Machine Chest Press)');
	await vi.waitFor(async () => expect(await heading()).toBe('Machine Chest Press'), SOON);
	await see('Starting weight (kg)');
	await page.type('main input', '30');
	await pressNamed('Use this weight');
	await logSet('Set 2 of 3');

	await press('::-p-aria([name="Finish workout"])');
	await page.waitForSelector('dialog[open]');
	await page.$$eval('dialog[open] button', (buttons) =>
		buttons.find((button) => button.textContent?.includes('Finish workout'))!.click()
	);
	await see('Push done');
	await pressNamed('Go to Today');
	await see('Start Pull');
	const { unsentSets } = await onDevice();
	expect(unsentSets.filter(({ removal }) => !removal)).toMatchObject([
		{ set: { exercise: 'machine-chest-press', weightKg: 30 } }
	]);
});

test('a new setup is downloaded when the connection returns while the app is open', async () => {
	await use();
	await site.set('stopped');
	// Not Today, which loads its own data again.
	await press('nav a[href="/history"]');
	await see("There's no connection.");
	const values = { userId: ann, revision: 2, setup: heavyDutyExampleSetup };
	db.insert(setupRevisions).values(values).run();
	try {
		await site.set('up');
		await vi.waitFor(async () => {
			expect(site.requests.filter((sent) => sent === 'GET /api/v1/offline').length).toBeGreaterThan(
				1
			);
			expect((await onDevice()).workingRevision).toBe(2);
		}, SOON);
	} finally {
		db.$client.prepare('delete from setup_revisions where revision = 2').run();
	}
});

test('a device with nothing downloaded says that it needs a connection once', async () => {
	await use();
	await signOut();
	await site.set('stopped');
	await reopen();
	await see('Ironaut needs a connection once before you can do a workout on this device.');
	expect(await text()).not.toContain('Start ');
	await reopen('/workout');
	await see('Ironaut needs a connection once before you can do a workout on this device.');
	await reopen('/workouts');
	await see('Ironaut needs a connection once before it can show your workouts on this device.');
	expect(await heading()).toBe('Workouts');
	expect(await text()).toContain('Try again');
});

/**
 * Waits until the page knows that its panel closed. The words go before that, and a card pressed in
 * between doesn't open.
 */
const panelClosed = () =>
	vi.waitFor(async () => expect(await page.$('dialog .panel')).toBeNull(), SOON);

/** The words of every card, then of the preview of each one. */
async function readWorkouts() {
	await see('Not done yet');
	const read = [await page.$eval('ul.workouts', (list) => (list as HTMLElement).innerText)];
	for (const name of ['Push', 'Pull', 'Legs']) {
		await press(`ul.workouts li button ::-p-text(${name})`);
		await see(`Start ${name}`);
		read.push(await page.$eval('dialog[open]', (panel) => (panel as HTMLElement).innerText));
		await pressNamed('Close');
		await panelClosed();
	}
	return read;
}

test('Workouts opens offline as it was online, and starts a workout that is not next', async () => {
	await use();
	await press('nav a[href="/setups"]');
	await press('main a[href="/workouts"]');
	const online = await readWorkouts();

	await site.set('stopped');
	await reopen('/workouts');
	await see("There's no connection.");
	expect(await heading()).toBe('Workouts');
	// Editing needs a connection, so offline the previews lack its buttons and the page says why.
	const EDITING_BUTTONS = '\nEdit\nRemove workout';
	const [cards, ...previews] = online;
	for (const preview of previews) expect(preview).toContain(EDITING_BUTTONS);
	expect(await readWorkouts()).toEqual([
		cards,
		...previews.map((preview) => preview.replace(EDITING_BUTTONS, ''))
	]);
	expect(await text()).toContain('Editing your workouts needs a connection.');

	// And from the navigation.
	await press('nav a[href="/"]');
	await see("Today's targets");
	await press('nav a[href="/setups"]');
	await press('main a[href="/workouts"]');
	await press('ul.workouts li button ::-p-text(Legs)');
	await pressNamed('Start Legs');
	await see('Starting weight');
	expect(await heading()).toBe('Barbell Squat');
});

test('a preview says why a workout cannot start, and offers to continue one in progress', async () => {
	await use();
	await site.set('stopped');
	await reopen('/workouts');
	const readPreview = () => page.$eval('dialog[open]', (panel) => (panel as HTMLElement).innerText);

	await press('ul.workouts li button ::-p-text(Legs)');
	await page.evaluate(() => {
		Storage.prototype.setItem = () => {
			throw new DOMException('Full', 'QuotaExceededError');
		};
	});
	await pressNamed('Start Legs');
	await vi.waitFor(
		async () => expect(await readPreview()).toContain("This device can't save a workout."),
		SOON
	);

	// A new page can save again.
	await reopen('/workouts');
	await press('ul.workouts li button ::-p-text(Legs)');
	await pressNamed('Start Legs');
	await see('Starting weight');
	await reopen('/workouts');
	await press('ul.workouts li button ::-p-text(Pull)');
	await vi.waitFor(async () => expect(await readPreview()).toContain('Continue workout'), SOON);
	expect(await readPreview()).not.toContain('Start Pull');
});

/** Changes whose device it is, as the service worker does when another tab signs out or in. */
const changeOwner = (change: Partial<Owner>, { keepsData }: { keepsData: boolean }) =>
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

/** From now on, this page's reads and writes of IndexedDB wait until `releaseStorage`. */
const holdStorage = () =>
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
const releaseStorage = () =>
	page.evaluate(() => (window as unknown as { releaseStorage?: () => void }).releaseStorage?.());

const openPushPreview = () => press('ul.workouts li button ::-p-text(Push)');

test.each([
	{ from: 'Today', path: '/', isOpenedOffline: true },
	{ from: 'Workouts', path: '/workouts', isOpenedOffline: true },
	{ from: 'Today, opened before the connection dropped,', path: '/', isOpenedOffline: false },
	{
		from: 'Workouts, opened before the connection dropped,',
		path: '/workouts',
		isOpenedOffline: false
	}
])(
	'a workout started offline from $from opens on a device that is slow to save it',
	async ({ path, isOpenedOffline }) => {
		await use();
		if (isOpenedOffline) await site.set('stopped');
		await reopen(path);
		if (path === '/workouts') await openPushPreview();
		await see('Start Push');
		await site.set('stopped');

		await holdStorage();
		await pressNamed('Start Push');
		// Long enough for the page to have been replaced, if it doesn't wait for the save.
		await new Promise((done) => setTimeout(done, 2000));
		await releaseStorage();
		await see('Starting weight (kg)');

		await reopen('/workout');
		await see('Starting weight (kg)');
	}
);

test.each([
	{ when: 'offline', isOpenedOffline: true },
	{ when: 'before the connection dropped', isOpenedOffline: false }
])(
	'an empty workout started from Workouts, opened $when, opens on a device that is slow to save it',
	async ({ isOpenedOffline }) => {
		await use();
		if (isOpenedOffline) await site.set('stopped');
		await reopen('/workouts');
		await see('Start empty workout');
		await site.set('stopped');

		await holdStorage();
		await pressNamed('Start empty workout');
		// As above.
		await new Promise((done) => setTimeout(done, 2000));
		await releaseStorage();
		await see('Finish workout');

		await reopen('/workout');
		await see('Finish workout');
	}
);

test('a workout opens without waiting to hear whose device it is', async () => {
	await use();
	await open('/');
	await see('Start Push');
	// The page asks this when the device isn't known to be anyone's. It gets no answer.
	const unanswered = site.hold('/health');
	await changeOwner({ account: null, changes: 9 }, { keepsData: false });

	await pressNamed('Start Push');
	await unanswered.answered;
	// Sooner than the page gives up on that answer, which takes 10 seconds.
	await page.waitForSelector('::-p-text(Starting weight)', { timeout: 7000 });
	unanswered.release();
});

/** Opens Workouts offline as Ann, with a preview open. */
async function openPreviewOffline() {
	await use('Ann');
	await site.set('stopped');
	await reopen('/workouts');
	await press('ul.workouts li button ::-p-text(Legs)');
	await see('Start Legs');
}

test.each([
	['is hidden', () => changeOwner({ isHidden: true, timesHidden: 1 }, { keepsData: true })],
	[
		'goes when they sign out',
		() => changeOwner({ account: null, changes: 9 }, { keepsData: false })
	],
	[
		'goes when Bob signs in',
		() => changeOwner({ account: String(bob), changes: 9 }, { keepsData: false })
	]
])("Workouts stops showing Ann's workouts offline once her data %s", async (_, change) => {
	await openPreviewOffline();

	await change();
	await see('Ironaut needs a connection once before it can show your workouts on this device.');
	expect(await heading()).toBe('Workouts');
	expect(await text()).not.toContain('Legs');

	// The preview that was open no longer stops the page from opening again.
	await site.set('up');
	await see('Not done yet');
});

test("Ann's open preview closes offline once the device has Bob's workouts", async () => {
	await openPreviewOffline();

	await changeOwner({ account: String(bob), changes: 9 }, { keepsData: true });
	await seeGone('Start Legs');
	await see('Not done yet');
});

test("Ann's saved data is replaced by Bob's, and hers that arrives late isn't kept", async () => {
	await use('Ann');
	const late = site.hold('/api/v1/offline');
	await page.reload();
	await late.answered;
	await takeSessionOf('Bob');
	// Another request tells the device that it's Bob's now.
	await page.evaluate(() => fetch('/health'));
	await vi.waitFor(async () => expect((await onDevice()).owner?.account).toBe(String(bob)), SOON);
	expect((await onDevice()).privateKeys).toEqual([]);

	late.release();
	// Long enough for it to have been saved, which takes a few milliseconds.
	await new Promise((done) => setTimeout(done, 1000));
	expect((await onDevice()).privateKeys).toEqual([]);

	await reopen();
	await vi.waitFor(async () => {
		expect((await onDevice()).privateKeys).toContain('saved-data');
	}, SOON);
	await signOut();
	await signIn('Ann');
	await see('Start Push');
});
