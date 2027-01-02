import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import {
	ann,
	buildCopy,
	chrome,
	logSet,
	onDevice,
	open,
	page,
	press,
	pressNamed,
	removeFolder,
	reopen,
	see,
	setsOnServer,
	signOut,
	site,
	SOON,
	startApp,
	startWorkout,
	use
} from './testing.ts';

/** Installing, what's stored, and moving to a new version. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
startApp();

test('Chrome finds nothing in the way of installing, and the manifest needs no sign-in', async () => {
	// Chrome never installs from a private window, which the other tests use.
	const page = await chrome.newPage();
	await page.goto(`${site.origin}/sign-in`);
	const session = await page.createCDPSession();
	const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');
	const { url, errors, data } = await session.send('Page.getAppManifest');
	// The whole address, because SvelteKit writes it out in full once the page has started.
	const touchIcon = await page.$eval(
		'link[rel="apple-touch-icon"]',
		(link) => (link as HTMLLinkElement).href
	);
	await page.close();

	expect(installabilityErrors).toEqual([]);
	expect(errors).toEqual([]);
	expect(url).toBe(`${site.origin}/manifest.webmanifest`);
	const manifest = JSON.parse(data!);
	expect(manifest).toMatchObject({
		name: 'Ironaut',
		display: 'standalone',
		start_url: '/',
		icons: [
			{ sizes: '192x192', purpose: 'any' },
			{ sizes: '512x512', purpose: 'any' },
			{ sizes: '512x512', purpose: 'maskable' }
		]
	});
	const manifestIcons = manifest.icons.map(({ src }: { src: string }) => site.origin + src);
	for (const address of [touchIcon, ...manifestIcons]) {
		const icon = await fetch(address);
		expect([icon.status, icon.headers.get('content-type')]).toEqual([200, 'image/png']);
	}
});

test('the service worker is checked for a new copy each time', async () => {
	const reply = await fetch(`${site.origin}/service-worker.js`);
	expect(reply.status).toBe(200);
	expect(reply.headers.get('cache-control')).toBe('no-cache');
});

test('only built files, static files and the empty page are cached', async () => {
	await use();
	await startWorkout();
	await logSet('Set 2 of 3');
	const paths = [
		'/',
		'/sign-in',
		'/setup',
		'/invite?token=made-up',
		'/health',
		'/workout',
		'/history',
		'/exercises',
		'/setups',
		'/settings',
		'/settings/equipment',
		'/settings/connections',
		'/settings/two-factor',
		'/oauth/authorize?client_id=x',
		'/api/v1/sessions',
		'/api/v1/offline',
		'/api/v1/setups/current',
		'/.well-known/oauth-protected-resource'
	];
	for (const path of paths) {
		// Some of these answer with an error or a redirect.
		await page.goto(site.origin + path).catch(() => {});
	}
	await open();
	await page.evaluate(async (paths) => {
		for (const path of paths) await fetch(path);
	}, paths);
	await signOut();
	for (const path of ['/sign-in', '/setup', '/health']) await page.goto(site.origin + path);
	for (const path of paths) {
		const sent = site.requests.filter((request) => request === `GET ${path}`);
		expect(sent.length, path).toBeGreaterThanOrEqual(2);
	}

	const stored = await page.evaluate(async () => {
		const files: { path: string; body: string }[] = [];
		for (const name of await caches.keys()) {
			const cache = await caches.open(name);
			for (const request of await cache.keys()) {
				const body = await (await cache.match(request))!.text();
				files.push({ path: new URL(request.url).pathname, body });
			}
		}
		return files;
	});
	// Titles are drawn offline too, in any alphabet Archivo has.
	const archivo = readFileSync('node_modules/@fontsource-variable/archivo/wdth.css', 'utf8');
	const fonts = [...archivo.matchAll(/files\/([\w-]+)\.woff2/g)].map(([, name]) => name);
	expect(fonts).toContain('archivo-latin-wdth-normal');
	for (const font of fonts) {
		// The build adds a hash to each file's name.
		expect(stored.map(({ path }) => path)).toContainEqual(
			expect.stringMatching(`^/_app/immutable/.*/${font}\\.[\\w-]+\\.woff2$`)
		);
	}
	const notBuilt = stored
		.map(({ path }) => path)
		.filter((path) => !path.startsWith('/_app/immutable/'));
	expect(notBuilt.sort()).toEqual([
		'/apple-touch-icon.png',
		'/favicon.svg',
		'/icon-192.png',
		'/icon-512.png',
		'/manifest.webmanifest',
		'/offline'
	]);
	const emptyPage = stored.find(({ path }) => path === '/offline')!.body;
	expect(emptyPage).not.toMatch(/\bAnn\b|@example\.com|accountId|Push|Bench/);
});

test('offline, the side navigation still has its mark and name', async () => {
	await use();
	await site.set('stopped');
	await reopen();
	await page.setViewport({ width: 1280, height: 800 });
	await see('Next workout');

	const brand = await page.waitForSelector('nav.sidebar .brand', { visible: true });
	expect(await brand!.evaluate((element) => element.textContent!.trim())).toBe('Ironaut');
	await vi.waitFor(async () => {
		const drawn = await brand!.$$eval('img', (images) =>
			images.map((image) => image.complete && image.naturalWidth > 0)
		);
		expect(drawn).toEqual([true, true]);
	}, SOON);
});

// Last, because it leaves the new version running.
test('a new version takes over once the old one is closed, and unsent sets are still there', async () => {
	const second = buildCopy([
		['src/lib/offline/OfflineToday.svelte', 'No workout in progress', 'No workout on the go'],
		['src/lib/workout/Today.svelte', '>In progress<', '>Under way<']
	]);
	const cacheNames = () => page.evaluate(() => caches.keys());
	try {
		await use();
		await startWorkout();
		site.blockedSender = ann;
		const [oldCache] = await cacheNames();
		await site.run(second);
		await page.evaluate(async () => {
			await (await navigator.serviceWorker.ready).update();
		});
		await vi.waitFor(async () => expect(await cacheNames()).toHaveLength(2), SOON);

		// Left open from the old version, it still works, and so do its files.
		await site.set('stopped');
		await logSet('Set 2 of 3');
		await press('nav a[href="/setups"]');
		await press('main a[href="/settings"]');
		await see('So does signing out.');
		await press('nav a[href="/"]');
		await see('Continue workout');
		expect(await cacheNames()).toContain(oldCache);
		await site.set('up');

		await vi.waitFor(
			async () => {
				// With nothing open, the new version can take over.
				await page.goto('about:blank');
				// Chrome waits until the old one has been idle for a moment after the last page's requests.
				await new Promise((done) => setTimeout(done, 2000));
				await open();
				expect(await cacheNames()).toHaveLength(1);
			},
			{ timeout: 20_000, interval: 500 }
		);
		expect(await cacheNames()).not.toContain(oldCache);
		await see('Under way');
		await see('1 set not sent yet');
		expect((await onDevice()).unsentSets).toHaveLength(1);
		expect(setsOnServer(ann)).toEqual([]);

		await signOut();
		await site.set('stopped');
		await reopen();
		await see('No workout on the go');
		expect((await onDevice()).unsentSets).toHaveLength(1);
		await pressNamed('Try again');
		await see('No workout on the go');
	} finally {
		removeFolder(second);
	}
});
