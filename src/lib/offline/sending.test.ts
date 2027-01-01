import { expect, test, vi } from 'vitest';
import {
	allConfirmed,
	ann,
	bob,
	comeToFront,
	changeWeight,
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
	seeGone,
	setsOnServer,
	site,
	SOON,
	startApp,
	startWorkout,
	takeSessionOf,
	text,
	use
} from './testing.ts';

/** Lost answers, two tabs, someone else signing in, and sets that the server refuses. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const REFUSED_WEIGHT = '66';
const REASON = 'No sets of 66 kg today.';
startApp([
	[
		'src/routes/api/v1/sets/+server.ts',
		'	const result = receiveSet(',
		`	if (input.value.weightKg === ${REFUSED_WEIGHT}) {
		return badInput({ field: 'weightKg', message: '${REASON}' });
	}
	const result = receiveSet(`
	]
]);

const sentSets = () => site.requests.filter((sent) => sent === 'POST /api/v1/sets');

/** The server stores the current set, and the connection drops before the device hears. */
async function logSetAndLoseAnswer(nextSet: string) {
	const answer = site.hold('/api/v1/sets');
	await logSet(nextSet);
	await answer.answered;
	await site.set('stopped');
	answer.release();
	await see('1 set not sent yet');
	expect(setsOnServer(ann)).toHaveLength(1);
}

test('a set whose answer was lost is sent again, and stored once', async () => {
	await use();
	await startWorkout();
	await logSetAndLoseAnswer('Set 2 of 3');

	await site.set('up');
	await reopen();
	await allConfirmed(ann);
	await seeGone('not sent yet');
	expect(setsOnServer(ann)).toHaveLength(1);
	expect(sentSets()).toHaveLength(2);
});

test('a set corrected after its answer was lost ends up corrected on the server', async () => {
	await use();
	await startWorkout();
	await logSetAndLoseAnswer('Set 2 of 3');

	await reopen('/history');
	await press('main a[href^="/history/"]');
	await pressNamed('Edit set 1 of Barbell Bench Press');
	const reps = await page.waitForSelector('dialog[open] input[name="fullReps"]');
	// A triple-click can miss while the panel slides in, and typing 9 then gives 96.
	await reps!.evaluate((input) => (input as HTMLInputElement).select());
	await reps!.type('9');
	await press('dialog[open] form[action="?/correct"] button[type="submit"]');
	await see('Set saved');
	await see('1 set not sent yet');

	await site.set('up');
	await allConfirmed(ann);
	expect(setsOnServer(ann)).toMatchObject([{ fullReps: 9 }]);
});

test('two tabs send each set once, and both counts change', async () => {
	await use();
	await startWorkout();
	site.blockedSender = ann;
	await logSet('Set 2 of 3');
	const other = await newPage();
	await inPage(other, () => open('/settings'));
	// Chrome stops drawing a page that's behind another.
	await page.bringToFront();
	await logSet('Set 3 of 3');
	await logSet('Set 1 of');
	const tabs = [page, other];
	for (const tab of tabs) await inPage(tab, () => see('3 sets not sent yet'));

	site.requests = [];
	site.blockedSender = null;
	await Promise.all(tabs.map((tab) => comeToFront(tab)));
	for (const tab of tabs) await inPage(tab, () => seeGone('not sent yet'));
	expect(setsOnServer(ann)).toHaveLength(3);
	expect(sentSets()).toHaveLength(3);
});

test('the server refuses a set if someone else signs in just before it arrives', async () => {
	await use('Ann');
	await startWorkout();
	await logSet('Set 2 of 3');
	await allConfirmed(ann);
	site.blockedSender = ann;
	site.requests = [];
	await logSet('Set 3 of 3');
	await vi.waitFor(() => expect(sentSets()).toHaveLength(1), SOON);

	// The page is told that it's Ann, and then Bob signs in.
	const whoIsIt = site.hold('/workout/account');
	site.blockedSender = null;
	await comeToFront();
	await whoIsIt.answered;
	await takeSessionOf('Bob');
	site.requests = [];
	whoIsIt.release();
	await vi.waitFor(() => expect(sentSets()).toHaveLength(1), SOON);

	await vi.waitFor(async () => expect((await onDevice()).owner?.account).toBe(String(bob)), SOON);
	expect(setsOnServer(bob)).toEqual([]);
	expect(setsOnServer(ann)).toHaveLength(1);
	const { unsentSets } = await onDevice();
	expect(unsentSets).toMatchObject([{ account: String(ann) }]);
	expect(unsentSets[0].refusal).toBeUndefined();

	await reopen('/history');
	await see('No workouts yet.');
	expect(await text()).not.toContain('not sent yet');
	expect(await text()).not.toContain('refused');

	await takeSessionOf('Ann');
	await reopen();
	await vi.waitFor(() => expect(setsOnServer(ann)).toHaveLength(2), SOON);
	expect(setsOnServer(bob)).toEqual([]);
});

test('a refused set is kept with the reason, and the ones behind it are sent', async () => {
	await use();
	await startWorkout();
	await changeWeight(REFUSED_WEIGHT);
	await logSet('Set 2 of 3');
	await see('1 set was refused by the server.');
	await changeWeight('60');
	await logSet('Set 3 of 3');
	await vi.waitFor(() => expect(setsOnServer(ann)).toMatchObject([{ weightKg: 60 }]), SOON);
	await seeGone('not sent yet');

	await reopen('/settings');
	await see('1 set was refused by the server.');
	await press('a::-p-text(See why)');
	await see(REASON);
	await see('Refused by the server');

	const before = sentSets().length;
	await pressNamed('Send again: Barbell Bench Press, 66 kg × 6 reps');
	await vi.waitFor(() => expect(sentSets().length).toBe(before + 1), SOON);
	await see(REASON);
	expect((await onDevice()).unsentSets).toHaveLength(1);

	await pressNamed('Discard: Barbell Bench Press, 66 kg × 6 reps');
	await seeGone(REASON);
	await reopen('/history');
	await see('Push');
	expect(await text()).not.toContain('refused');
	expect((await onDevice()).unsentSets).toEqual([]);
	expect(setsOnServer(ann)).toHaveLength(1);
});
