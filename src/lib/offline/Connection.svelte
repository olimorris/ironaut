<!--
	Says when there's no connection, and puts things right once it's back. Refreshes what the device keeps
	for doing workouts offline. In every page.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { hasNavigation } from '#lib/ui/navigation.ts';
	import { askWho } from './ask-who.ts';
	import { connection, openAgain } from './connection.svelte.ts';
	import { refreshSavedData } from './refresh.ts';

	/** How often to try the server. */
	const TRY_EVERY_MS = 5000;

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

	function backOnline() {
		connection.isOffline = false;
		if (page.error?.offline) {
			if (!connection.keepPageOpen) openAgain(page.url);
		} else if (page.route.id === '/') {
			// Other pages may have something typed in them.
			void invalidateAll();
		}
	}

	afterNavigate(() => {
		// A page that opened shows that the server is back.
		if (!page.error) tryNow();
	});

	// Runs when the app opens, when the connection returns and whenever a page gets new data, which is
	// also what happens after something is changed, such as the setup.
	$effect(() => {
		void page.data;
		refreshIfOnline();
	});

	function refreshIfOnline() {
		// Nobody has to be signed in on the pages without navigation.
		if (connection.isOffline || !hasNavigation(page.route.id)) return;
		void refreshSavedData();
	}

	/** A phone can keep the app open in the background for days. */
	function onVisibilityChange() {
		tryNow();
		if (document.visibilityState === 'visible') refreshIfOnline();
	}

	onMount(() => {
		if (!navigator.onLine) lostConnection();
	});
</script>

<svelte:window onoffline={lostConnection} ononline={() => tryNow()} />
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
