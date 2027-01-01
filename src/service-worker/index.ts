// `tsconfig.json` checks this file along with the pages, and has only a page's types.
/// <reference lib="webworker" />
/**
 * Opens the app when the server can't be reached, and decides whose private data the device keeps. See
 * the ADR on opening Ironaut offline in docs/adr.
 *
 * It stores only the files listed below, in a cache for this version. No reply to a page or an API
 * request is ever stored.
 */
import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { self } from '$app/service-worker';
import { ACCOUNT_HEADER, NOBODY } from '#lib/offline/format.ts';
import { hidePrivateData, readOwner, updateOwner, type Owner } from '#lib/offline/store.ts';
import { isFromGateway, unreachableData } from '#lib/offline/unreachable.ts';

const CACHE_PREFIX = 'ironaut-files-';
const CACHE_NAME = CACHE_PREFIX + version;

/** An empty page that starts the app. It's built without anyone signed in. */
const EMPTY_PAGE = '/offline';

/** The app's built files and everything in `static/`. They're the same for everyone. */
const filePaths = new Set(
	[...immutable, ...assets].map(({ path }) => `/${path.replace(/^\//, '')}`)
);

/** How long the server has to answer, including any wait for the device's storage first. */
const ANSWER_WITHIN_MS = 10_000;
/** After that, how long pages are told so straight away. They check for themselves meanwhile. */
const STAY_DOWN_MS = 30_000;

/** Forms that sign someone in. Their replies name whoever was signed in before. */
const SIGN_IN_PATHS = ['/sign-in', '/setup', '/invite'];

/** When a page last ran out of time or couldn't reach the server, or 0 if it has answered since. */
let downSince = 0;
const isDown = () => Date.now() - downSince < STAY_DOWN_MS;

self.addEventListener('install', (event) => {
	// `reload` skips the browser's own cache. If any file is missing, this version isn't installed.
	const all = [EMPTY_PAGE, ...filePaths].map((path) => new Request(path, { cache: 'reload' }));
	event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(all)));
});

// There's no `skipWaiting`, so this waits until no page needs the version before.
self.addEventListener('activate', (event) => event.waitUntil(takeOver()));

async function takeOver() {
	const names = await caches.keys();
	const oldNames = names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME);
	await Promise.all(oldNames.map((name) => caches.delete(name)));
	await self.clients.claim();
}

self.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;

	const isGet = request.method === 'GET';
	if (isGet && filePaths.has(url.pathname)) {
		event.respondWith(openFile(request, url));
	} else if (request.mode === 'navigate') {
		event.respondWith(openPage(event, url));
	} else if (isGet && url.pathname.endsWith('/__data.json')) {
		event.respondWith(loadPageData(event, url));
	} else if (isGet && url.pathname === '/_app/version.json') {
		// SvelteKit waits for this before it shows an error, and never gives up on it.
		event.respondWith(loadNewestVersion(request));
	} else {
		// Any other reply can say that the session has ended, such as when a set is sent.
		event.respondWith(ask(event, url).catch(() => Response.error()));
	}
});

async function openFile(request: Request, { pathname }: URL) {
	const cache = await caches.open(CACHE_NAME);
	return (await cache.match(pathname, { ignoreVary: true })) ?? fetch(request);
}

/** Opening a page, or sending a plain form. */
async function openPage(event: FetchEvent, url: URL) {
	try {
		const reply = await ask(event, url);
		return isFromGateway(reply) ? await openEmptyPage() : reply;
	} catch {
		return openEmptyPage();
	}
}

async function openEmptyPage() {
	const cache = await caches.open(CACHE_NAME);
	return (await cache.match(EMPTY_PAGE, { ignoreVary: true })) ?? Response.error();
}

/** The data for a page that's opened from another one. */
async function loadPageData(event: FetchEvent, url: URL) {
	if (isDown()) return unreachableData();
	try {
		const reply = await ask(event, url);
		return isFromGateway(reply) ? unreachableData() : reply;
	} catch {
		return unreachableData();
	}
}

async function loadNewestVersion(request: Request) {
	if (isDown()) return Response.error();
	return inTime(fetch(request), startTimeLimit()).catch(() => Response.error());
}

/**
 * Sends a request on to the server, unchanged, and takes in what the reply says about who's signed
 * in before the page gets it. Don't send a copy of the request: a form from another site would then
 * look like one of ours.
 */
async function ask(event: FetchEvent, url: URL): Promise<Response> {
	const { request } = event;
	// A form may have been saved even if the reply is slow, so there's no limit on those here. The API's
	// callers set their own.
	const hasLimit = request.method === 'GET' && !url.pathname.startsWith('/api/');
	const timeLimit = hasLimit ? startTimeLimit() : undefined;
	let before: Owner | null;
	let reply: Response;
	try {
		// A page can hold the storage for as long as it likes. Without the owner, a reply for someone else
		// couldn't remove the owner's data, so if this runs out of time, nothing is sent.
		before = await inTime(
			readOwner().catch(() => null),
			timeLimit
		);
		reply = await inTime(fetch(request), timeLimit);
	} catch (error) {
		// A page can stop a request itself.
		if (hasLimit && !request.signal.aborted) downSince = Date.now();
		throw error;
	}
	if (isFromGateway(reply)) {
		if (hasLimit) downSince = Date.now();
		return reply;
	}
	downSince = 0;
	// With storage blocked there's nothing to remove, and the page still has to open.
	if (before) await takeIn(event, url, reply, before).catch(() => {});
	return reply;
}

async function takeIn(event: FetchEvent, url: URL, reply: Response, before: Owner) {
	const now = await ownerAfter(event.request, url, reply, before);
	if (now?.isHidden) event.waitUntil(findOutWho().catch(() => {}));
}

/** Whose device it is, now that this reply has arrived. Undefined if the reply says nothing about it. */
async function ownerAfter({ method, mode }: Request, url: URL, reply: Response, before: Owner) {
	// A browser hides where a page redirects to. Signing out does, and so does having been signed out,
	// but so do forms that have nothing to do with it.
	const hidesWhere = reply.type === 'opaqueredirect';
	// Another site can send a plain form here, and it comes without the cookie. So its reply can't say
	// that nobody is signed in.
	const isPlainForm = method === 'POST' && mode === 'navigate';
	const signsIn = method === 'POST' && SIGN_IN_PATHS.includes(url.pathname);
	if (hidesWhere || isPlainForm || signsIn) return hidePrivateData();

	const account = reply.headers.get(ACCOUNT_HEADER);
	if (account) return updateOwner(account, before);
	if (await sendsToSignIn(reply)) return updateOwner(NOBODY, before);
}

/** Asks the server itself, because the page may never send another request. */
async function findOutWho() {
	const before = await readOwner();
	const reply = await fetch('/health', {
		cache: 'no-store',
		signal: AbortSignal.timeout(ANSWER_WITHIN_MS)
	});
	const account = reply.headers.get(ACCOUNT_HEADER);
	if (account) await updateOwner(account, before);
}

/** SvelteKit's own form of a redirect, for a page's data or a form sent by script. */
async function sendsToSignIn(reply: Response) {
	if (!reply.headers.get('content-type')?.includes('application/json')) return false;
	const body = await reply
		.clone()
		.json()
		.catch(() => null);
	return body?.type === 'redirect' && String(body.location).startsWith('/sign-in');
}

const startTimeLimit = () => AbortSignal.timeout(ANSWER_WITHIN_MS);

/** Rejects if `work` isn't done by the time limit. Without one, it waits for as long as it takes. */
function inTime<T>(work: Promise<T>, timeLimit?: AbortSignal) {
	return new Promise<T>((done, failed) => {
		timeLimit?.addEventListener('abort', () => failed(timeLimit.reason), { once: true });
		work.then(done, failed);
	});
}
