<!--
	Says when there's no connection, and puts things right once it's back. Keeps what a workout needs to
	be opened offline. In every page.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import type { WorkoutData } from '#lib/workout/active-workout.svelte.ts';
	import { WorkoutStorage } from '#lib/workout/storage.ts';
	import { askWho } from './ask-who.ts';
	import { connection, openAgain } from './connection.svelte.ts';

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

	// The page's data is what the workout is drawn from, so it's kept for as long as the workout is.
	$effect(() => {
		if (page.route.id !== '/workout' || page.error) return;
		const { accountId, weightUnit, exercises, equipment, history } = page.data as WorkoutData & {
			accountId: number;
		};
		const received: WorkoutData = { weightUnit, exercises, equipment, history };
		new WorkoutStorage(accountId).saveWorkoutData(received);
	});

	onMount(() => {
		if (!navigator.onLine) lostConnection();
	});
</script>

<svelte:window onoffline={lostConnection} ononline={() => tryNow()} />
<svelte:document onvisibilitychange={() => tryNow()} />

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
