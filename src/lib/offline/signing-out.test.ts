import { expect, test, vi } from 'vitest';
import { sessions } from '#lib/server/db/schema.ts';
import {
	ann,
	db,
	logSentAndUnsentSets,
	nothingPrivateLeft,
	onDevice,
	open,
	page,
	press,
	pressNamed,
	reopen,
	see,
	setsOnServer,
	site,
	SOON,
	startApp,
	text
} from './testing.ts';

/** What signing out leaves on the device. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
startApp();

const onlyAnnsUnsentSetIsLeft = async () => {
	await nothingPrivateLeft();
	expect((await onDevice()).unsentSets).toMatchObject([
		{ account: String(ann), session: { setupDay: 'push' }, set: { weightKg: 60 } }
	]);
};

test.each([
	['Today', '/', 'signOut'],
	['Settings', '/settings', 'signOutEverywhere']
])('signing out from %s leaves only the unsent set', async (_, path, action) => {
	await logSentAndUnsentSets();
	await open(path);
	await press(`form[action="?/${action}"] button`);
	await page.waitForSelector('input[name="login"]');
	await onlyAnnsUnsentSetIsLeft();

	await site.set('stopped');
	await reopen();
	await see('No workout in progress');
	expect(await text()).not.toContain('not sent yet');
});

test("private data goes even if the page after signing out never loads, and isn't shown", async () => {
	await logSentAndUnsentSets();
	await open('/');
	const next = site.hold('/sign-in');
	const whoIsIt = site.hold('/health');
	await press('form[action="?/signOut"] button');
	await Promise.all([next.answered, whoIsIt.answered]);
	await site.set('stopped');
	next.release();
	whoIsIt.release();

	// Nothing has said who's signed in, so it's hidden.
	await see('Signing in needs a connection.');
	expect((await onDevice()).owner).toMatchObject({ account: String(ann), isHidden: true });
	await reopen('/');
	await see('No workout in progress');
	await reopen('/workout');
	await see('needs a connection');
	expect(await text()).not.toContain('Set 3 of 3');

	await site.set('up');
	await page.waitForSelector('input[name="login"]');
	await onlyAnnsUnsentSetIsLeft();
});

test('a redirect that is not about signing out leaves the workout alone', async () => {
	await logSentAndUnsentSets();
	const { owner } = await onDevice();
	// A plain form, as when a script hasn't loaded. The reply is a redirect that the browser hides.
	await page.evaluate(() => {
		const form = Object.assign(document.createElement('form'), {
			method: 'POST',
			action: '/sign-in?/startAgain'
		});
		document.body.append(form);
		form.submit();
	});
	await page.waitForNavigation();
	await open('/');
	await see('Continue workout');
	await vi.waitFor(async () => {
		expect((await onDevice()).owner).toMatchObject({ changes: owner!.changes, isHidden: false });
	}, SOON);
	expect((await onDevice()).owner!.timesHidden).toBeGreaterThan(owner!.timesHidden);
	await pressNamed('Continue workout');
	await see('Set 3 of 3');
});

test("a form from another site can't remove the workout", async () => {
	await logSentAndUnsentSets();
	const { owner } = await onDevice();
	// Another site to the browser, so the form comes without Ann's cookie.
	await page.goto(`${site.origin.replace('localhost', '127.0.0.1')}/health`);
	await page.evaluate((action) => {
		const form = Object.assign(document.createElement('form'), { method: 'POST', action });
		document.body.append(form);
		form.submit();
	}, `${site.origin}/sign-in`);
	await see('form submissions are forbidden');
	expect(page.url()).toBe(`${site.origin}/sign-in`);

	await open('/');
	await see('Continue workout');
	expect((await onDevice()).owner!.changes).toBe(owner!.changes);
});

test.each([
	['opens a page', () => reopen('/')],
	['follows a link', () => press('nav a[href="/history"]')],
	['sends a set', () => pressNamed('Done')]
])('a session the server ended leaves only unsent sets once the person %s', async (_, reach) => {
	await logSentAndUnsentSets();
	db.delete(sessions).run();
	await reach();

	await nothingPrivateLeft();
	const { unsentSets } = await onDevice();
	expect(unsentSets.length).toBeGreaterThan(0);
	expect(unsentSets.every(({ account }) => account === String(ann))).toBe(true);
	expect(setsOnServer(ann)).toHaveLength(1);
});
