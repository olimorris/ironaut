import { expect, test, vi } from 'vitest';
import {
	allConfirmed,
	ann,
	changeWeight,
	inPage,
	logSet,
	newPage,
	open,
	page,
	pressNamed,
	see,
	site,
	SOON,
	startApp,
	startWorkout,
	text,
	use
} from './testing.ts';

/** Opening a workout on a device whose storage is slow to answer, or never does. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
startApp();

/** From now on, IndexedDB doesn't open in this page until `answerFromStorage`. */
const holdStorage = () =>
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
	await holdStorage();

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
