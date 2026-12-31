import { expect, test, vi } from 'vitest';
import {
	allConfirmed,
	ann,
	logSet,
	onDevice,
	page,
	pressNamed,
	reopen,
	see,
	seeGone,
	setsOnServer,
	site,
	SOON,
	startApp,
	startWorkout,
	use,
	heading
} from './testing.ts';

/** Carrying on with a workout without a connection. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
startApp();

test('a workout carries on without a connection, and comes back when the app is reopened', async () => {
	await use();
	await startWorkout();
	await logSet('Set 2 of 3');
	await allConfirmed(ann);
	expect(setsOnServer(ann)).toHaveLength(1);

	await site.set('stopped');
	await logSet('Set 3 of 3');
	await see('1 set not sent yet');

	await reopen();
	await see('Continue workout');
	await see('1 set not sent yet');
	await pressNamed('Continue workout');
	await see('Set 3 of 3');
	await logSet('Set 1 of');
	await see('2 sets not sent yet');

	await reopen('/workout');
	await see('2 sets not sent yet');
	expect(await heading()).not.toBe('Barbell Bench Press');
	const { unsentSets, privateKeys } = await onDevice();
	expect(unsentSets).toHaveLength(2);
	expect(privateKeys.filter((key) => key.startsWith('sets/'))).toHaveLength(1);
	for (const unsent of unsentSets) {
		expect(unsent).toMatchObject({ account: String(ann), session: { setupDay: 'push' } });
		expect(unsent.set.sessionId).toBe(unsent.session.id);
	}
});

test.each(['since before the connection dropped', 'offline'])(
	'a workout open %s is not reloaded or reset when the connection returns',
	async (opened) => {
		await use();
		await startWorkout();
		await site.set('stopped');
		if (opened === 'offline') await reopen('/workout');
		await logSet('Set 2 of 3');
		// The browser says so itself when a phone loses its signal, but not when a server stops.
		await page.evaluate(() => dispatchEvent(new Event('offline')));
		await see("There's no connection.");
		await page.evaluate(() => Object.assign(window, { isSamePage: true }));
		await page.$eval('main input', (input) => {
			(input as HTMLInputElement).value = '61.5';
			input.dispatchEvent(new Event('input', { bubbles: true }));
			input.dispatchEvent(new Event('change', { bubbles: true }));
			input.id = 'same-field';
		});

		await site.set('up');
		await seeGone("There's no connection.");
		// Long enough for a reload to have begun.
		await new Promise((done) => setTimeout(done, 1000));
		expect(await page.evaluate(() => 'isSamePage' in window)).toBe(true);
		expect(await page.$eval('#same-field', (input) => (input as HTMLInputElement).value)).toBe(
			'61.5'
		);
		await see('Set 2 of 3');

		// The next Done sends both.
		await logSet('Set 3 of 3');
		await vi.waitFor(() => expect(setsOnServer(ann)).toHaveLength(2), SOON);
	}
);
