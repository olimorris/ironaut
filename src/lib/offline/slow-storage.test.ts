import { expect, test, vi } from 'vitest';
import {
	allConfirmed,
	ann,
	bob,
	changeWeight,
	holdStorage,
	inPage,
	logSet,
	newPage,
	onDevice,
	open,
	page,
	press,
	pressNamed,
	reopen,
	see,
	site,
	SOON,
	startApp,
	startWorkout,
	takeSessionOf,
	text,
	use
} from './testing.ts';

/** Opening and changing a workout on a device whose storage is slow to answer, or never does. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
startApp();

/** In the pages opened from now on, IndexedDB doesn't open until `answerFromStorage`. */
const holdStorageOfNextPage = () =>
	page.evaluateOnNewDocument(() => {
		const answered = new Promise<void>((done) => {
			Object.assign(window, { answerFromStorage: done });
		});
		const { set } = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'onsuccess')!;
		Object.defineProperty(IDBOpenDBRequest.prototype, 'onsuccess', {
			set(this: IDBOpenDBRequest, listener: (event: Event) => void) {
				set!.call(this, (event: Event) => void answered.then(() => listener.call(this, event)));
			}
		});
	});

const answerFromStorage = () =>
	page.evaluate(() => (window as unknown as { answerFromStorage: () => void }).answerFromStorage());

test.each([
	['online', 'up', 'No workout in progress'],
	['offline', 'stopped', 'needs a connection']
] as const)('%s, a workout appears once slow storage is read', async (_, mode, textBefore) => {
	await use();
	await startWorkout();
	await logSet('Set 2 of 3');
	await allConfirmed(ann);
	await site.set(mode);
	await holdStorageOfNextPage();

	const openedAt = Date.now();
	await open('/workout');
	// It waits for 3 seconds. The rest is for a busy machine.
	expect(Date.now() - openedAt).toBeGreaterThan(2900);
	expect(Date.now() - openedAt).toBeLessThan(15_000);
	await see(textBefore);
	expect(await text()).not.toContain('Set 2 of 3');
	await answerFromStorage();
	await see('Set 2 of 3');

	// Only the open workout knows about this problem, so it would go if the workout were opened afresh.
	await changeWeight('');
	await pressNamed('Done');
	const problem = 'Enter a weight from 0 to';
	await see(problem);
	await inPage(await newPage(), async () => {
		await open('/workout');
		// The blank is kept on the device, so this tab has it too.
		await changeWeight('60');
		await logSet('Set 3 of 3');
	});
	await see('Set 3 of 3');
	expect(await text()).toContain(problem);
});

/** Keeps a transaction open on the private data, as a page that's stuck would, until `letGo`. */
const holdPrivateData = () =>
	page.evaluate(
		() =>
			new Promise<void>((held, failed) => {
				let isHeld = true;
				Object.assign(window, { letGo: () => (isHeld = false) });
				const opening = indexedDB.open('ironaut-private', 1);
				opening.onerror = () => failed(opening.error);
				opening.onsuccess = () => {
					const store = opening.result.transaction('private', 'readwrite').objectStore('private');
					// A transaction ends once it has nothing left to do.
					const keepBusy = () => {
						held();
						if (isHeld) store.get('owner').onsuccess = keepBusy;
						else opening.result.close();
					};
					store.get('owner').onsuccess = keepBusy;
				};
			})
	);

const letGo = () => page.evaluate(() => (window as unknown as { letGo: () => void }).letGo());

test('a page opens offline after 10 seconds if another page holds the private data', async () => {
	await use();
	const other = await newPage();
	await holdPrivateData();
	site.requests = [];

	await inPage(other, async () => {
		const openedAt = Date.now();
		await open('/exercises');
		await see('needs a connection');
		const took = Date.now() - openedAt;
		expect(took).toBeGreaterThan(9000);
		// The app then waits up to 3 seconds for the same storage. The rest is for a busy machine.
		expect(took).toBeLessThan(19_000);
	});
	// Nothing could be done with a reply, so the server wasn't asked.
	expect(site.requests.filter((request) => request.includes('/exercises'))).toEqual([]);

	await letGo();
	await inPage(other, async () => {
		await vi.waitFor(() => expect(site.requests).toContain('GET /exercises'), SOON);
		await see('Barbell Bench Press');
		expect(await text()).not.toContain('needs a connection');
	});
});

test('a page still opens from the server if the service worker has no storage', async () => {
	await use();
	const target = await page
		.browserContext()
		.waitForTarget((target) => target.type() === 'service_worker');
	const serviceWorker = await target.worker();
	await serviceWorker!.evaluate(() => {
		IDBFactory.prototype.open = () => {
			throw new DOMException('Blocked', 'SecurityError');
		};
	});

	const openedAt = Date.now();
	await open('/exercises');
	await see('Barbell Bench Press');
	expect(Date.now() - openedAt).toBeLessThan(9000);
});

const BENCH = 'Barbell Bench Press';
const PRESS = 'Dumbbell Shoulder Press';
const weightButton = `button[aria-label^="Weight in kg for ${BENCH}, set 1:"]`;
const readWeight = () =>
	page.$eval(weightButton, (button) => button.getAttribute('aria-label')!.split(': ').at(-1));
const readExercises = () =>
	page.$$eval('section.exercise h2', (names) => names.map((name) => name.textContent!.trim()));
/** Unlike `onDevice`, this answers while the page's IndexedDB is held. */
const unsavedWorkoutKeys = () =>
	page.evaluate(() => Object.keys(localStorage).filter((key) => key.endsWith('/unsaved-workout')));

/** Puts two exercises in a workout on the one-page screen, and waits until that's saved. */
async function startOnePageWorkout() {
	await open('/workouts');
	await pressNamed('Start empty workout');
	for (const exercise of [BENCH, PRESS]) {
		await pressNamed('Add exercise');
		await page.waitForSelector('dialog[open] input');
		await page.type('dialog[open] input', exercise);
		await press(`dialog[open] li button::-p-text(${exercise})`);
		await vi.waitFor(async () => expect(await readExercises()).toContain(exercise), SOON);
		await vi.waitFor(async () => expect(await page.$('dialog .panel')).toBeNull(), SOON);
	}
	await vi.waitFor(async () => expect(await unsavedWorkoutKeys()).toEqual([]), SOON);
	expect(await readExercises()).toEqual([BENCH, PRESS]);
}

async function typeWeight(weight: string) {
	await press(weightButton);
	await page.waitForSelector('dialog[open] input[inputmode="decimal"]');
	await page.type('dialog[open] input[inputmode="decimal"]', weight);
	await pressNamed('Close');
	await vi.waitFor(async () => expect(await page.$('dialog .panel')).toBeNull(), SOON);
	expect(await readWeight()).toBe(weight);
}

test('on one page, a typed weight and a moved exercise survive a reload before they are saved', async () => {
	await use();
	await startOnePageWorkout();

	await holdStorage();
	await typeWeight('55');
	await pressNamed(`Options for ${BENCH}`);
	await pressNamed('Move down');
	await vi.waitFor(async () => expect(await readExercises()).toEqual([PRESS, BENCH]), SOON);
	await page.reload();

	await see('Finish workout');
	expect(await readExercises()).toEqual([PRESS, BENCH]);
	expect(await readWeight()).toBe('55');
	await vi.waitFor(async () => expect(await unsavedWorkoutKeys()).toEqual([]), SOON);
	// It's in IndexedDB now, and not only in memory.
	await reopen('/workout');
	await see('Finish workout');
	expect(await readExercises()).toEqual([PRESS, BENCH]);
	expect(await readWeight()).toBe('55');
});

test('with one set at a time, a typed weight survives the page closing before it is saved', async () => {
	await use();
	await startWorkout();
	await vi.waitFor(async () => expect(await unsavedWorkoutKeys()).toEqual([]), SOON);

	await holdStorage();
	await changeWeight('55');
	await reopen('/workout');

	await see('Set 1 of 3');
	expect(await page.$eval('main input', (input) => (input as HTMLInputElement).value)).toBe('55');
});

test("a change that wasn't saved goes once someone else has signed in", async () => {
	await use('Ann');
	await startWorkout();
	await vi.waitFor(async () => expect(await unsavedWorkoutKeys()).toEqual([]), SOON);
	await holdStorage();
	await changeWeight('55');
	expect(await unsavedWorkoutKeys()).toHaveLength(1);
	await page.goto('about:blank');

	await takeSessionOf('Bob');
	await open('/');
	await see('Start Push');
	await vi.waitFor(async () => {
		const { owner, localKeys } = await onDevice();
		expect(owner?.account).toBe(String(bob));
		expect(localKeys).toEqual([]);
	}, SOON);
	expect(await text()).not.toContain('Continue workout');
});
