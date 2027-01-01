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
