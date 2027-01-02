import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import {
	allConfirmed,
	ann,
	comeToFront,
	inPage,
	logSet,
	onDevice,
	open,
	openChrome,
	page,
	press,
	pressNamed,
	removeFolder,
	reopen,
	see,
	seeGone,
	setsOnServer,
	site,
	SOON,
	startApp,
	startWorkout,
	text,
	use
} from './testing.ts';

/** What's logged without a connection waits on the device, shows in History and is sent later. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
startApp();

const seeOnServer = (setCount: number) =>
	vi.waitFor(() => expect(setsOnServer(ann)).toHaveLength(setCount), SOON);

/** Opens the panel for a set on a past workout's page. */
async function openSet(name: string) {
	await pressNamed(`Edit ${name}`);
	await page.waitForSelector('dialog[open] input[name="fullReps"]');
}

async function correctReps(name: string, reps: string) {
	await openSet(name);
	await page.$eval(
		'dialog[open] input[name="fullReps"]',
		(element, reps) => {
			const input = element as HTMLInputElement;
			input.value = reps;
			input.dispatchEvent(new Event('input', { bubbles: true }));
		},
		reps
	);
	await press('dialog[open] form[action="?/correct"] button[type="submit"]');
	await see('Set saved');
}

async function removeSet(name: string) {
	await openSet(name);
	await press('dialog[open] form[action="?/remove"] button[type="submit"]');
	await see('Set removed');
}

/** From the list, because the workout's ID isn't known. */
async function openPastWorkout() {
	await press('main a[href^="/history/"]');
	await page.waitForSelector('::-p-aria([name="Edit set 1 of Barbell Bench Press"])');
}

test('a workout logged offline, then corrected offline, is the same on the server', async () => {
	await use();
	await site.set('stopped');
	await reopen();
	await startWorkout();
	await logSet('Set 2 of 3');
	await logSet('Set 3 of 3');
	await logSet('Set 1 of');

	await reopen('/history');
	await see('Waiting to send');
	await see('3 sets not sent yet');
	expect(await text()).toContain('Push');
	expect(await text()).toContain('Barbell Bench Press');
	await openPastWorkout();
	await correctReps('set 1 of Barbell Bench Press', '9');
	await removeSet('set 2 of Barbell Bench Press');
	await see('× 9 reps');
	// The server never had the one that was removed, so there's nothing to tell it.
	await see('2 sets not sent yet');
	const kept = (await onDevice()).unsentSets.map(({ set }) => set);
	expect(setsOnServer(ann)).toEqual([]);

	await site.set('up');
	await allConfirmed(ann);
	const stored = setsOnServer(ann);
	expect(stored).toHaveLength(2);
	expect(stored[0].fullReps).toBe(9);
	expect(new Set(stored.map(({ id }) => id))).toEqual(new Set(kept.map(({ id }) => id)));
	await seeGone('not sent yet');
	await see('× 9 reps');
	expect(await text()).not.toContain('Waiting to send');
});

test('what waits is still there after the browser is closed and opened again', async () => {
	const profile = mkdtempSync(join(tmpdir(), 'ironaut-profile-'));
	let browser = await openChrome(profile);
	try {
		await inPage(await browser.newPage(), async () => {
			await use();
			await startWorkout();
			// Online, it's on the device before the server has answered.
			const answer = site.hold('/api/v1/sets');
			await logSet('Set 2 of 3');
			await answer.answered;
			expect((await onDevice()).unsentSets).toHaveLength(1);
			answer.release();
			await allConfirmed(ann);
			await logSet('Set 3 of 3');
			await allConfirmed(ann);

			site.blockedSender = ann;
			await logSet('Set 1 of');
			await open('/history');
			await openPastWorkout();
			await correctReps('set 1 of Barbell Bench Press', '9');
			await removeSet('set 2 of Barbell Bench Press');
			await see('3 sets not sent yet');
			await open('/workout');
			await press('::-p-aria([name="Finish workout"])');
			await page.waitForSelector('dialog[open]');
			await page.$$eval('dialog[open] button', (buttons) =>
				buttons.find((button) => button.textContent?.includes('Finish workout'))!.click()
			);
			await see('Push done');
			await pressNamed('Go to Today');
			await see('Next workout');
		});
		await browser.close();

		browser = await openChrome(profile);
		await inPage(await browser.newPage(), async () => {
			await open('/');
			await see('3 sets not sent yet');
			await see('Start Pull');
			const { unsentSets } = await onDevice();
			expect(unsentSets.filter(({ edit }) => edit)).toMatchObject([{ set: { fullReps: 9 } }]);
			expect(unsentSets.filter(({ removal }) => removal)).toHaveLength(1);
			expect(unsentSets.filter(({ edit, removal }) => !edit && !removal)).toHaveLength(1);

			site.blockedSender = null;
			await open('/');
			await allConfirmed(ann);
			await seeOnServer(2);
			expect(setsOnServer(ann)[0].fullReps).toBe(9);
		});
	} finally {
		await browser.close();
		removeFolder(profile);
	}
});

test('it is sent when the connection returns, the app opens or it comes to the front', async () => {
	await use();
	await startWorkout();
	await site.set('stopped');
	await logSet('Set 2 of 3');
	await see("There's no connection.");
	await site.set('up');
	await seeOnServer(1);
	await allConfirmed(ann);

	site.blockedSender = ann;
	await logSet('Set 3 of 3');
	await see('1 set not sent yet');
	site.blockedSender = null;
	await comeToFront();
	await seeOnServer(2);
	await allConfirmed(ann);

	site.blockedSender = ann;
	await logSet('Set 1 of');
	await see('1 set not sent yet');
	site.blockedSender = null;
	await reopen('/settings');
	await seeOnServer(3);
});

test('every page says how many sets are waiting, once', async () => {
	await use();
	await startWorkout();
	site.blockedSender = ann;
	await logSet('Set 2 of 3');
	await logSet('Set 3 of 3');
	const paths = [
		...['/', '/workout', '/history', '/workouts', '/exercises', '/setups', '/settings'],
		...['/settings/equipment', '/settings/password', '/settings/two-factor'],
		...['/settings/connections']
	];
	for (const path of paths) {
		await open(path);
		await see('2 sets not sent yet');
		expect((await text()).split('not sent yet'), path).toHaveLength(2);
	}

	site.blockedSender = null;
	await comeToFront();
	await seeGone('not sent yet');
});

test('History has a waiting workout online, and keeps it while it catches up', async () => {
	await use();
	await startWorkout();
	site.blockedSender = ann;
	await logSet('Set 2 of 3');
	await open('/history');
	await see('Waiting to send');
	await openPastWorkout();
	await see('Waiting to send');
	await press('nav a[href="/history"]');
	await see('Filter by exercise');

	// The page's new data is held back, so it has been sent but the page doesn't have it yet.
	const newData = site.hold('/history/__data.json?x-sveltekit-invalidated=101');
	site.blockedSender = null;
	await comeToFront();
	await allConfirmed(ann);
	await newData.answered;
	const countWorkouts = () => page.$$eval('main a[href^="/history/"]', (links) => links.length);
	await seeGone('Waiting to send');
	expect(await countWorkouts()).toBe(1);
	newData.release();
	// Long enough for it to have been drawn.
	await new Promise((done) => setTimeout(done, 1000));
	expect(await countWorkouts()).toBe(1);
	expect(await text()).not.toContain('Waiting to send');
});
