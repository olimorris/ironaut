import { expect, test, vi } from 'vitest';
import {
	allConfirmed,
	ann,
	bob,
	inPage,
	logSentAndUnsentSets,
	logSet,
	newPage,
	nothingPrivateLeft,
	onDevice,
	open,
	page,
	pressNamed,
	reopen,
	see,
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

/** One person's workouts are never another's, and nothing late brings them back. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
startApp();

test("Bob never sees or sends Ann's unsent set, and she still has it afterwards", async () => {
	await logSentAndUnsentSets();
	const [annsSet] = (await onDevice()).unsentSets;
	await signOut();

	await use('Bob');
	expect(await text()).not.toContain('not sent yet');
	await startWorkout();
	await logSet('Set 2 of 3');
	await allConfirmed(bob);
	expect(setsOnServer(bob)).toHaveLength(1);
	expect(setsOnServer(bob)[0].id).not.toBe(annsSet.id);

	await site.set('stopped');
	await reopen();
	await see('Continue workout');
	expect(await text()).not.toContain('not sent yet');
	await pressNamed('Continue workout');
	await see('Set 2 of 3');
	await site.set('up');
	await signOut();

	await use('Ann');
	await see('1 set not sent yet');
	expect((await onDevice()).unsentSets).toEqual([annsSet]);
	expect(setsOnServer(ann).map(({ id }) => id)).not.toContain(annsSet.id);
	expect(setsOnServer(bob)).toHaveLength(1);
});

test("Ann's workout goes when Bob's session replaces hers", async () => {
	await logSentAndUnsentSets();
	await takeSessionOf('Bob');
	await open('/');
	await see('Next workout');

	await vi.waitFor(async () => {
		const { owner, privateKeys } = await onDevice();
		expect(owner?.account).toBe(String(bob));
		// Both are Bob's own. Another test checks what's in them.
		const bobsKeys = ['last-working-setup', 'saved-data'];
		expect(privateKeys.filter((key) => !bobsKeys.includes(key))).toEqual([]);
	}, SOON);
	expect(await text()).not.toContain('not sent yet');
	expect((await onDevice()).unsentSets).toHaveLength(1);
});

test('a reply for Ann that arrives after she signed out brings nothing back', async () => {
	await use('Ann');
	await startWorkout();
	const stored = site.hold('/api/v1/sets');
	await logSet('Set 2 of 3');
	await stored.answered;

	const other = await newPage();
	await inPage(other, signOut);
	await vi.waitFor(async () => expect((await onDevice(other)).owner?.account).toBeNull(), SOON);
	stored.release();

	// The server has the set, so it's no longer unsent, and it isn't kept as private data either.
	await vi.waitFor(async () => expect((await onDevice(other)).unsentSets).toEqual([]), SOON);
	expect(setsOnServer(ann)).toHaveLength(1);
	const { owner, privateKeys } = await onDevice(other);
	expect([owner?.account, privateKeys]).toEqual([null, []]);
});

test('a page for Ann that arrives after she signed out does not make the device hers', async () => {
	await use('Ann');
	await startWorkout();
	const late = site.hold('/workout');
	const other = await newPage();
	const opening = other.goto(`${site.origin}/workout`);
	await late.answered;
	await signOut();
	await nothingPrivateLeft();

	late.release();
	await opening;
	// Long enough for the page to have saved something, which takes a few milliseconds.
	await new Promise((done) => setTimeout(done, 1000));
	const { owner, privateKeys } = await onDevice();
	expect([owner?.account, privateKeys]).toEqual([null, []]);
});

test('a set whose page closed too soon, and an earlier version, are moved out of localStorage', async () => {
	await use('Ann');
	site.blockedSender = ann;
	await page.evaluate((account) => {
		const session = {
			id: '00000000-0000-4000-8000-000000000001',
			date: '2026-12-30',
			startedAt: '2026-12-30T10:00:00.000Z',
			setupDay: 'pull'
		};
		const set = {
			id: '00000000-0000-4000-8000-000000000002',
			sessionId: session.id,
			exercise: 'barbell-row',
			equipment: 'none',
			position: 1,
			weightKg: 50,
			fullReps: 8,
			partialReps: 0,
			restPauseReps: 0,
			isWarmup: false,
			reachedFailure: false,
			setupRevision: 1,
			completedAt: '2026-12-30T10:05:00.000Z'
		};
		const prefix = `ironaut-workouts/${account}/`;
		localStorage.setItem(`${prefix}sets/${set.id}`, JSON.stringify({ set, isConfirmed: false }));
		localStorage.setItem(
			`${prefix}sessions/${session.id}`,
			JSON.stringify({ session, isConfirmed: false })
		);
	}, ann);

	await reopen();
	await see('1 set not sent yet');
	await vi.waitFor(async () => {
		const { localKeys, unsentSets } = await onDevice();
		expect(localKeys).toEqual([]);
		expect(unsentSets).toMatchObject([{ account: String(ann), session: { setupDay: 'pull' } }]);
	}, SOON);

	await signOut();
	await signIn('Ann');
	await see('1 set not sent yet');
});
