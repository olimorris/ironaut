import { setTimeout as wait } from 'node:timers/promises';
import { expect, test, vi } from 'vitest';
import { open, page, see, seeGone, site, SOON, startApp, text, use } from './testing.ts';

/** An offline page opening again once the server is back, and people going elsewhere meanwhile. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
startApp();

const NO_CONNECTION = "There's no connection.";
/** On the page only if it came from the server. */
const EXERCISES_FROM_SERVER = 'Barbell Bench Press';

/**
 * Finds the link, to tap it later. Chrome holds back a test's scripts while a page is opening itself
 * again, but not its taps.
 */
async function findExercisesLink() {
	const link = await page.waitForSelector('::-p-aria([name="Exercises"][role="link"])');
	const { x, y } = await link!.clickablePoint();
	return { tap: () => page.mouse.click(x, y) };
}

/**
 * Waits until a link tapped just before is opening its page. SvelteKit requests the page's data when the
 * link is pressed, but can wait 100 ms after the tap before it navigates, to let the browser repaint.
 */
const startsOpeningTappedPage = () =>
	// A timer in the same page, started later, so it can't end before SvelteKit's.
	page.evaluate(() => new Promise<void>((done) => setTimeout(done, 100)));

/** Makes SvelteKit wait the full 100 ms between a tap on a link and the navigation. */
const delayNavigation = () => page.evaluate(() => void (window.requestAnimationFrame = () => 0));

/** Call before a tap. Returns how long after the tap the page noticed that the server is back. */
async function timeFromTapToNotice() {
	const times = await page.evaluateHandle((notice) => {
		const times = { tapped: NaN, noticed: NaN };
		window.addEventListener('click', () => (times.tapped = performance.now()), { capture: true });
		new MutationObserver((_, observer) => {
			if (document.body.innerText.includes(notice)) return;
			times.noticed = performance.now();
			observer.disconnect();
		}).observe(document.body, { childList: true, subtree: true });
		return times;
	}, NO_CONNECTION);
	return () => times.evaluate(({ tapped, noticed }) => noticed - tapped);
}

async function openHistoryOffline() {
	await use();
	await site.set('stopped');
	await open('/history');
	await see(NO_CONNECTION);
	site.requests = [];
}

const requested = (path: string) =>
	vi.waitFor(() => expect(site.requests).toContain(`GET ${path}`), SOON);

/** Waits until the offline page knows that the server is back, and has had time to open itself again. */
async function noticesServer() {
	// It refreshes the device's copy as soon as it knows.
	await requested('/api/v1/offline');
	await wait(500);
}

/** Marks the open document, to tell later whether it has been replaced. */
const markDocument = () =>
	page.evaluate(() => void Object.assign(window, { isSameDocument: true }));
const isSameDocument = () => page.evaluate(() => 'isSameDocument' in window);

/** Waits for a page from the server, and checks that nothing replaces it. */
async function endsOn(path: string, words: string) {
	await see(words);
	await wait(1000);
	expect(new URL(page.url()).pathname).toBe(path);
	expect(await text()).toContain(words);
	expect(await text()).not.toContain('needs a connection');
	expect(await text()).not.toContain(NO_CONNECTION);
}

test('an offline page opens again by itself once the server is back', async () => {
	await openHistoryOffline();
	await markDocument();
	await site.set('up');

	await requested('/history');
	await vi.waitFor(async () => expect(await isSameDocument()).toBe(false), SOON);
	await seeGone(NO_CONNECTION);
	expect(new URL(page.url()).pathname).toBe('/history');
});

test('a full page that is opening as the server comes back is not cancelled', async () => {
	await openHistoryOffline();
	const health = site.hold('/health');
	const exercises = site.hold('/exercises');
	await site.set('up');
	await health.answered;

	// Chrome lets an address that's typed in win anyway, so this is how a link opens a full page.
	await page.evaluate(() => location.assign('/exercises'));
	await exercises.answered;
	health.release();
	await noticesServer();
	exercises.release();

	await endsOn('/exercises', EXERCISES_FROM_SERVER);
	expect(site.requests).not.toContain('GET /history');
});

test('a tapped page that is opening as the server comes back is not cancelled', async () => {
	await openHistoryOffline();
	const exercisesLink = await findExercisesLink();
	const health = site.hold('/health');
	const exercises = site.hold('/exercises/__data.json');
	await site.set('up');
	await health.answered;
	// Any answer, such as one to another tab, has the service worker ask the server for pages again.
	await page.evaluate(async () => void (await fetch('/api/v1/offline')));

	await exercisesLink.tap();
	await startsOpeningTappedPage();
	await exercises.answered;
	health.release();
	await seeGone(NO_CONNECTION);
	await wait(500);
	exercises.release();

	await endsOn('/exercises', EXERCISES_FROM_SERVER);
	expect(site.requests).not.toContain('GET /history');
});

test('a page tapped just before the server is noticed is the one that opens', async () => {
	await openHistoryOffline();
	const exercisesLink = await findExercisesLink();
	const health = site.hold('/health');
	// Keeps this document open, so that it can still say when it noticed.
	const exercises = site.hold('/exercises/__data.json');
	await site.set('up');
	await health.answered;
	// Any answer, such as one to another tab, has the service worker ask the server for pages again.
	await page.evaluate(async () => void (await fetch('/api/v1/offline')));
	await delayNavigation();
	const readTimeToNotice = await timeFromTapToNotice();

	await exercisesLink.tap();
	health.release();
	await seeGone(NO_CONNECTION);
	await wait(500);
	expect(site.requests).not.toContain('GET /history');
	// Any later, and SvelteKit would have started the navigation already.
	const timeToNotice = await readTimeToNotice();
	expect(timeToNotice).toBeGreaterThan(0);
	expect(timeToNotice).toBeLessThan(100);
	exercises.release();

	await endsOn('/exercises', EXERCISES_FROM_SERVER);
	expect(site.requests).not.toContain('GET /history');
});

test('the offline page still opens again after a click on a link that leads nowhere', async () => {
	await openHistoryOffline();
	const exercisesLink = await findExercisesLink();
	const health = site.hold('/health');
	await site.set('up');
	await health.answered;
	await page.evaluate(() =>
		window.addEventListener('click', (event) => event.preventDefault(), { capture: true })
	);

	await exercisesLink.tap();
	health.release();

	await requested('/history');
	await endsOn('/history', 'History');
});

test('a page tapped while the offline page is opening again is the one that stays', async () => {
	await openHistoryOffline();
	const exercisesLink = await findExercisesLink();
	const history = site.hold('/history');
	await site.set('up');
	await history.answered;

	await exercisesLink.tap();
	await vi.waitFor(() => expect(site.requests.join()).toContain('GET /exercises'), SOON);
	history.release();

	await endsOn('/exercises', EXERCISES_FROM_SERVER);
});

test('going back while the offline page is opening again works too', async () => {
	await openHistoryOffline();
	await (await findExercisesLink()).tap();
	await see('Seeing and adding exercises needs a connection.');
	const exercises = site.hold('/exercises');
	await site.set('up');
	await exercises.answered;

	// `page.goBack` would wait for the page that's being held.
	const devtools = await page.createCDPSession();
	const { entries, currentIndex } = await devtools.send('Page.getNavigationHistory');
	await devtools.send('Page.navigateToHistoryEntry', { entryId: entries[currentIndex - 1].id });
	await vi.waitFor(() => expect(site.requests.join()).toContain('GET /history'), SOON);
	exercises.release();

	await seeGone(NO_CONNECTION);
	await endsOn('/history', 'History');
});

test('the offline page still opens again after someone stops leaving it', async () => {
	await openHistoryOffline();
	const health = site.hold('/health');
	const exercises = site.hold('/exercises');
	await site.set('up');
	await health.answered;

	const opening = page.goto(`${site.origin}/exercises`);
	opening.catch(() => {});
	await exercises.answered;
	health.release();
	await noticesServer();
	expect(site.requests).not.toContain('GET /history');
	const devtools = await page.createCDPSession();
	await devtools.send('Page.stopLoading');
	exercises.release();

	await requested('/history');
	await endsOn('/history', 'History');
});
