<!--
	Says when there's no connection, and puts things right once it's back. Sends what's waiting on this
	device, and refreshes what it keeps for doing workouts offline. In every page.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { afterNavigate, beforeNavigate, invalidateAll } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { hasNavigation } from '#lib/ui/navigation.ts';
	import {
		accountToShowOffline,
		onWorkoutStorageChange,
		WorkoutStorage
	} from '#lib/workout/storage.ts';
	import { askWho } from './ask-who.ts';
	import { connection, openAgain, openChosenPageInstead, sending } from './connection.svelte.ts';
	import { refreshSavedData } from './refresh.ts';
	import { sendWaiting } from './send.ts';

	/** How often to try the server. */
	const TRY_EVERY_MS = 5000;
	/** When to send again if the server answers, but couldn't take something. */
	const SEND_AGAIN_AFTER_MS = 30_000;
	/** Longer than the service worker waits for a page, so by then this one would have gone. */
	const LEAVE_WITHIN_MS = 15_000;
	/** Longer than SvelteKit waits after a click on a link, which is 100 ms at most. */
	const NAVIGATE_WITHIN_MS = 1000;

	const lostConnection = () => (connection.isOffline = true);
	let tryNow = () => {};

	$effect(() => {
		if (page.error?.offline) lostConnection();
	});

	$effect(() => {
		if (!connection.isOffline) return;
		let isStopped = false;
		(async () => {
			while (!isStopped) {
				if (document.visibilityState === 'visible' && (await askWho()) !== undefined) {
					if (!isStopped) backOnline();
					return;
				}
				await new Promise<void>((done) => {
					const timer = setTimeout(done, TRY_EVERY_MS);
					tryNow = () => {
						clearTimeout(timer);
						done();
					};
				});
			}
		})();
		return () => {
			isStopped = true;
			tryNow();
		};
	});

	/** Set on an offline page whose server is back. */
	let canReopen = $state(false);

	/** Set while the browser opens a full page in place of this one. */
	let isLeaving = $state(false);
	let leavingTimer: ReturnType<typeof setTimeout> | undefined;

	/** Set from a click on a link until SvelteKit starts the navigation. It lets the browser repaint first. */
	let isLinkClicked = $state(false);
	let linkClickedTimer: ReturnType<typeof setTimeout> | undefined;

	/** Has to run after SvelteKit's own click handler, which is on the `<html>` element. */
	function onWindowClick(event: MouseEvent) {
		const isOnLink = event.target instanceof Element && event.target.closest('a') !== null;
		// SvelteKit prevents the browser's own navigation when it's going to navigate itself.
		if (!isOnLink || !event.defaultPrevented) return;
		isLinkClicked = true;
		clearTimeout(linkClickedTimer);
		// Something else may have prevented it, and then no navigation follows.
		linkClickedTimer = setTimeout(() => (isLinkClicked = false), NAVIGATE_WITHIN_MS);
	}

	beforeNavigate((navigation) => {
		// From here `isLeaving` or `navigating.to` says so, unless the navigation is cancelled.
		isLinkClicked = false;
		clearTimeout(linkClickedTimer);
		if (!navigation.willUnload) {
			openChosenPageInstead(navigation);
			return;
		}
		isLeaving = true;
		clearTimeout(leavingTimer);
		// Nothing says so if the person stops it, or if it turns out to be a download.
		leavingTimer = setTimeout(() => (isLeaving = false), LEAVE_WITHIN_MS);
	});

	$effect(() => {
		// Opening this page again would cancel a navigation to another.
		const isNavigating = isLinkClicked || isLeaving || navigating.to !== null;
		if (!canReopen || !page.error?.offline || connection.keepPageOpen || isNavigating) return;
		canReopen = false;
		openAgain(page.url);
	});

	function backOnline() {
		connection.isOffline = false;
		if (page.error?.offline) {
			canReopen = true;
		} else if (page.route.id === '/' || page.route.id === '/workouts') {
			// Other pages may have something typed in them.
			void invalidateAll();
		}
	}

	afterNavigate(() => {
		canReopen = false;
		// A page that opened shows that the server is back.
		if (!page.error) tryNow();
	});

	// Runs when the app opens, when the connection returns and whenever a page gets new data, which is
	// also what happens after something is changed, such as the setup.
	$effect(() => {
		void page.data;
		sendAndRefresh();
	});

	function sendAndRefresh() {
		// Nobody has to be signed in on the pages without navigation.
		if (connection.isOffline || !hasNavigation(page.route.id)) return;
		void sendWaiting();
		void refreshSavedData();
	}

	// These pages show what the server has. Loading it again also refreshes the device's copy.
	const showsServersHistory = (id: string | null) =>
		id === '/' || id === '/workouts' || Boolean(id?.startsWith('/history'));

	// Once the server has more. A workout keeps its own record of what was sent.
	let timesSentWhenLoaded = 0;
	$effect(() => {
		if (sending.timesSent === timesSentWhenLoaded) return;
		timesSentWhenLoaded = sending.timesSent;
		const id = untrack(() => page.route.id);
		if (showsServersHistory(id)) void invalidateAll();
	});

	// Once this device hears that the person deleted their workouts, whichever tab or request it heard from.
	const readClearedAt = () => {
		const account = accountToShowOffline();
		return account === null ? undefined : new WorkoutStorage(account).readWorkoutsClearedAt();
	};
	onMount(() => {
		let clearedAt = readClearedAt();
		return onWorkoutStorageChange(() => {
			const clearedBefore = clearedAt;
			clearedAt = readClearedAt();
			if (clearedAt === undefined || clearedAt === clearedBefore) return;
			if (showsServersHistory(page.route.id) && !page.error) void invalidateAll();
			else void refreshSavedData();
		});
	});

	$effect(() => {
		if (sending.timesLeftWaiting === 0) return;
		const timer = setTimeout(() => {
			// If the app isn't in front by then, coming back to it sends them.
			if (document.visibilityState === 'visible' && !connection.isOffline) void sendWaiting();
		}, SEND_AGAIN_AFTER_MS);
		return () => clearTimeout(timer);
	});

	/** A phone can keep the app open in the background for days. */
	function onVisibilityChange() {
		tryNow();
		if (document.visibilityState === 'visible') sendAndRefresh();
	}

	onMount(() => {
		if (!navigator.onLine) lostConnection();
	});
</script>

<svelte:window onclick={onWindowClick} onoffline={lostConnection} ononline={() => tryNow()} />
<svelte:document onvisibilitychange={onVisibilityChange} />

<!-- Always here, because screen readers only announce changes to a region they know about. -->
<div role="status">
	{#if connection.isOffline}
		<p>There's no connection.</p>
	{/if}
</div>

<style>
	p {
		margin: 0;
		padding: var(--space-2) var(--space-5);
		background: var(--color-card);
		color: var(--color-quiet);
		font-size: var(--text-label);
		line-height: 1.4;
		text-align: center;
	}
</style>
