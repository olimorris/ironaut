import { expect, test, vi } from 'vitest';
import {
	logSet,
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
	text,
	use
} from './testing.ts';

/** Start in the navigation, on a phone. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
startApp();

const START = 'nav.bottom-bar a.start';

/** Waits until Start has this name, which is what screen readers hear. */
const startSays = (name: string) =>
	vi.waitFor(async () => {
		expect(await page.$eval(START, (start) => start.getAttribute('aria-label'))).toBe(name);
	}, SOON);

const sessionsOnDevice = async () =>
	(await onDevice()).privateKeys.filter((key) => key.startsWith('sessions/'));

const path = () => new URL(page.url()).pathname;

test('Start starts the workout it names, and then continues it and starts no other', async () => {
	await use();
	await open('/exercises');
	await startSays('Start Push');

	await press(START);
	await see('Starting weight (kg)');
	expect(path()).toBe('/workout');
	await startSays('Continue Push');
	const started = await sessionsOnDevice();
	expect(started).toHaveLength(1);

	await open('/history');
	await startSays('Continue Push');
	await press(START);
	await see('Starting weight (kg)');
	expect(await sessionsOnDevice()).toEqual(started);
});

test.each([
	['Today', '/'],
	['a page that needs a connection', '/exercises']
])('with the server stopped, Start works from %s', async (_, from) => {
	await use();
	await open(from);
	await site.set('stopped');
	// Today was loaded with a connection. The other page is opened without one.
	if (from !== '/') await reopen(from);

	await startSays('Start Push');
	await press(START);
	await see('Starting weight (kg)');
	expect(await sessionsOnDevice()).toHaveLength(1);

	await reopen(from);
	await startSays('Continue Push');
	await press(START);
	await see('Starting weight (kg)');
	expect(await sessionsOnDevice()).toHaveLength(1);
});

test.each([
	['was open before the connection dropped', false],
	['was opened without a connection', true]
])(
	'after a workout is finished on a workout page that %s, Start opens the next',
	async (_, isReopened) => {
		await use();
		await startWorkout();
		await site.set('stopped');
		if (isReopened) await reopen('/workout');
		await logSet('Set 2 of 3');
		await pressNamed('Finish workout');
		await press('dialog[open] ::-p-aria([name="Finish workout"][role="button"])');
		await startSays('Start Pull');

		await press(START);

		await startSays('Continue Pull');
		await see('Starting weight (kg)');
		expect(path()).toBe('/workout');
	}
);

test('leaving unsaved changes through Start asks first, and staying starts no workout', async () => {
	await use();
	await open('/workouts/edit?workout=push');
	await page.type('::-p-aria([name="Name"][role="textbox"])', ' day');
	await startSays('Start Push');
	const questions: string[] = [];
	let isStaying = true;
	page.on('dialog', (dialog) => {
		questions.push(dialog.message());
		void (isStaying ? dialog.dismiss() : dialog.accept());
	});

	await press(START);
	await vi.waitFor(() => expect(questions).toHaveLength(1), SOON);
	// Long enough for a workout to have been saved, if one had been started.
	await new Promise((done) => setTimeout(done, 500));
	expect(await sessionsOnDevice()).toEqual([]);
	expect(path()).toBe('/workouts/edit');

	isStaying = false;
	await press(START);
	await see('Starting weight (kg)');
	expect(questions).toEqual(Array(2).fill('Leave without saving? Your changes will be lost.'));
	expect(await sessionsOnDevice()).toHaveLength(1);
});

test("Start says why, and stays on the page, if the device can't save a workout", async () => {
	await use();
	await open('/exercises');
	await startSays('Start Push');
	await page.evaluate(() => {
		Storage.prototype.setItem = () => {
			throw new DOMException('Full', 'QuotaExceededError');
		};
	});

	await press(START);

	await see("This device can't save a workout.");
	expect(path()).toBe('/exercises');
	expect(await sessionsOnDevice()).toEqual([]);
});

test('without a connection, Setup still leads to Workouts and Settings', async () => {
	await use();
	await site.set('stopped');
	await reopen('/setups');
	await see('Seeing and changing your setup needs a connection.');
	expect(await text()).toContain('Settings');

	await press('main a[href="/settings"]');
	await see('So does signing out.');
	await press('main a[aria-label="Back to Setup"]');
	await press('main a[href="/workouts"]');
	await see('Next workout');
	await press('ul.workouts li button');
	await pressNamed('Start Push');
	await see('Starting weight (kg)');
});
