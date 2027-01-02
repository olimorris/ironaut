import { beforeAll, expect, test, vi } from 'vitest';
import { setupRevisions } from '#lib/server/db/schema.ts';
import { defaultSetup } from '#lib/setup/index.ts';
import {
	bob,
	changeOwner,
	db,
	holdStorage,
	inPage,
	newPage,
	onDevice,
	open,
	page,
	press,
	pressNamed,
	releaseStorage,
	reopen,
	see,
	site,
	SOON,
	startApp,
	text,
	use
} from './testing.ts';

/** Leaving a finished or cancelled workout on a device that's slow to save that it ended. */

vi.setConfig({ testTimeout: 90_000, hookTimeout: 120_000 });
startApp();

/** Ann has the screen that shows one set at a time, and Bob the one-page screen. */
type Username = 'Ann' | 'Bob';

beforeAll(() => {
	const screens = { ...defaultSetup.screens, workoutStyle: 'one-page' as const };
	const setup = { ...defaultSetup, screens };
	db.insert(setupRevisions).values({ userId: bob, revision: 2, setup }).run();
});

type Connection = 'opened offline' | 'opened before the connection dropped' | 'online';

/** Starts Push, and leaves its page open with this connection. */
async function startPush(username: Username, connection: Connection) {
	await use(username);
	if (connection === 'opened offline') await site.set('stopped');
	await reopen();
	await pressNamed('Start Push');
	await see('Starting weight');
	if (connection === 'opened before the connection dropped') await site.set('stopped');
}

async function doFirstSet(username: Username) {
	await page.waitForSelector('main form input');
	await page.type('main form input', '60');
	await pressNamed('Use this weight');
	if (username === 'Ann') {
		await pressNamed('Done');
		await see('Set 2 of 3');
	} else {
		await pressNamed('Barbell Bench Press, set 1 done');
		await vi.waitFor(async () => {
			const { privateKeys, unsentSets } = await onDevice();
			const isSent = privateKeys.some((key) => key.startsWith('sets/'));
			expect(isSent || unsentSets.length === 1).toBe(true);
		}, SOON);
	}
}

/** From here until `releaseStorage`, the page can't save that the workout ended. */
async function finishWithStorageHeld() {
	await holdStorage();
	await pressNamed('Finish workout');
	await press('dialog[open] ::-p-aria([name="Finish workout"][role="button"])');
}

/** Cancels the workout, from the panel that Finish opens. */
async function cancelWorkout() {
	await pressNamed('Finish workout');
	await pressNamed('Cancel workout');
	await see('Cancel this workout?');
	await pressNamed('Cancel workout');
}

const path = () => new URL(page.url()).pathname;

/** Long enough for the page to have been replaced, if it doesn't wait for the save. */
const waitToBeReplaced = () => new Promise((done) => setTimeout(done, 2000));

async function releaseOnceReplaced() {
	await waitToBeReplaced();
	await releaseStorage();
}

/** Today offers this workout as a new one, and not the finished one to continue. */
async function todayOffers(workoutName: string) {
	await vi.waitFor(async () => {
		expect(path()).toBe('/');
		const shown = await text();
		expect(shown).not.toContain('Continue workout');
		expect(shown).toContain('Next workout');
		expect(shown).toContain(`Start ${workoutName}`);
	}, SOON);
}

/** The finished workout hasn't come back, now or after the app is opened again. */
async function staysFinished(nextWorkout: string) {
	await vi.waitFor(async () => {
		expect((await onDevice()).privateKeys).not.toContain('workout-in-progress');
	}, SOON);
	await reopen();
	await todayOffers(nextWorkout);
	await reopen('/workout');
	await vi.waitFor(async () => expect(await text()).toMatch(/no workout in progress/i), SOON);
}

const usernames: Username[] = ['Ann', 'Bob'];
const connections: Connection[] = [
	'opened offline',
	'opened before the connection dropped',
	'online'
];
const cases = usernames.flatMap((username) =>
	connections.map((connection) => ({
		username,
		connection,
		screen: username === 'Ann' ? 'one-set' : 'one-page'
	}))
);

test.each(cases)(
	'a workout finished early on the $screen screen stays finished after Go to Today, $connection',
	async ({ username, connection }) => {
		await startPush(username, connection);
		await doFirstSet(username);

		await finishWithStorageHeld();
		// The Finish screen doesn't wait for the save.
		await see('Push done');
		await pressNamed('Go to Today');
		await releaseOnceReplaced();

		await todayOffers('Pull');
		await staysFinished('Pull');
	}
);

test.each(cases)(
	'a workout finished on the $screen screen with no set done stays finished, $connection',
	async ({ username, connection }) => {
		await startPush(username, connection);

		await finishWithStorageHeld();
		// Only this page needs Today's data before it leaves by itself, so it stays without it.
		if (connection === 'opened before the connection dropped') {
			await see('Workout finished');
			await pressNamed('Go to Today');
		}
		await releaseOnceReplaced();

		await todayOffers('Push');
		await staysFinished('Push');
	}
);

test.each(cases)(
	'a workout cancelled on the $screen screen goes to Today and stays gone, $connection',
	async ({ username, connection }) => {
		await startPush(username, connection);
		await doFirstSet(username);

		await holdStorage();
		await cancelWorkout();
		await see('Workout cancelled');
		expect(await text()).not.toContain('Push done');
		await releaseOnceReplaced();

		await todayOffers('Push');
		await staysFinished('Push');
	}
);

test.each(usernames)(
	'cancelling in one of two tabs, as %s, ends it in the other',
	async (username) => {
		await startPush(username, 'online');
		await doFirstSet(username);
		const otherTab = await newPage();
		await inPage(otherTab, async () => {
			await open('/workout');
			await see('Barbell Bench Press');
			await otherTab.evaluate(() => {
				const noteFinishScreen = () => {
					if (document.body.innerText.includes('Push done')) {
						Object.assign(window, { hasShownFinishScreen: true });
					}
				};
				new MutationObserver(noteFinishScreen).observe(document.body, {
					childList: true,
					subtree: true
				});
			});
		});

		await page.bringToFront();
		await cancelWorkout();
		await todayOffers('Push');

		await inPage(otherTab, async () => {
			await todayOffers('Push');
			expect(await otherTab.evaluate(() => 'hasShownFinishScreen' in window)).toBe(false);
		});
	}
);

test.each(connections.filter((connection) => connection !== 'online'))(
	'a finished workout stays finished after leaving through the navigation, %s',
	async (connection) => {
		await startPush('Ann', connection);
		await doFirstSet('Ann');

		await finishWithStorageHeld();
		await see('Push done');
		await press('nav.bottom-bar a[href="/history"]');
		await releaseOnceReplaced();

		await vi.waitFor(() => expect(path()).toBe('/history'), SOON);
		await staysFinished('Pull');
	}
);

test('a finished workout stays finished after going back to Today without a connection', async () => {
	await startPush('Ann', 'opened before the connection dropped');
	await doFirstSet('Ann');

	await finishWithStorageHeld();
	await see('Push done');
	await page.evaluate(() => history.back());
	await releaseOnceReplaced();

	await todayOffers('Pull');
	await staysFinished('Pull');
});

test.each(connections.filter((connection) => connection !== 'online'))(
	'the offer to save a finished workout is still there when its page opens, %s',
	async (connection) => {
		await startPush('Bob', connection);
		await doFirstSet('Bob');
		await pressNamed('Options for Dumbbell Shoulder Press');
		await pressNamed('Remove exercise');

		await finishWithStorageHeld();
		await see('Push done');
		await pressNamed('Update Push');
		await releaseOnceReplaced();

		await see('Update Push?');
		await see('Remove Dumbbell Shoulder Press');
		expect(await text()).not.toContain('Nothing to save');
		await staysFinished('Pull');
	}
);

test.each(cases)(
	'Start on the Finish screen of the $screen screen opens a new workout that lasts, $connection',
	async ({ username, connection }) => {
		await startPush(username, connection);
		await doFirstSet(username);

		await finishWithStorageHeld();
		await see('Push done');
		// Its name still says Push, and changes once the end is saved.
		await press('nav.bottom-bar a.start');
		await see('Starting weight');
		await releaseOnceReplaced();
		expect(await text()).not.toContain('Push done');
		await vi.waitFor(async () => {
			const { privateKeys } = await onDevice();
			expect(privateKeys.filter((key) => key.startsWith('sessions/'))).toHaveLength(2);
		}, SOON);

		await reopen('/workout');
		await see('Starting weight');
		expect(await text()).toContain('Pull');
	}
);

test('a finished workout can be left without waiting to hear whose device it is', async () => {
	await use();
	await reopen();
	await see('Start Push');
	// The page asks this when the device isn't known to be anyone's. It gets no answer.
	const unanswered = site.hold('/health');
	await changeOwner({ account: null, changes: 9 }, { keepsData: false });
	await pressNamed('Start Push');
	await unanswered.answered;
	await see('Starting weight');

	await pressNamed('Finish workout');
	await press('dialog[open] ::-p-aria([name="Finish workout"][role="button"])');
	// Sooner than the page gives up on that answer, which takes 10 seconds.
	await page.waitForFunction(() => location.pathname === '/', { timeout: 5000 });
	unanswered.release();
});
