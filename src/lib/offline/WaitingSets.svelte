<!--
	How many of the person's sets are waiting to be sent, unless the page itself says so, and whether any
	were refused. In every page. Draws nothing when there are none.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		accountToShowOffline,
		onWorkoutStorageChange,
		WorkoutStorage
	} from '#lib/workout/storage.ts';
	import { unsentSetsOnScreen, unsentSetsText } from '#lib/workout/unsent-sets.svelte.ts';
	import { sending } from './connection.svelte.ts';

	let waitingCount = $state(0);
	let refusedCount = $state(0);

	/**
	 * The service worker keeps track of whose device it is. Without one, someone else may have signed in
	 * since, so only the server's answer counts.
	 */
	function accountToShow(): number | null {
		const account = accountToShowOffline();
		if (navigator.serviceWorker?.controller) return account;
		return account !== null && sending.signedInAccount === String(account) ? account : null;
	}

	function countSets() {
		const account = accountToShow();
		const storage = account === null ? null : new WorkoutStorage(account);
		waitingCount = storage?.countWaitingSets() ?? 0;
		refusedCount = storage?.readRefusedSets().length ?? 0;
	}

	onMount(() => onWorkoutStorageChange(countSets));
	// Again when the server has said who's signed in.
	$effect(countSets);

	/** History lists them itself. */
	let isOnHistory = $derived(page.url?.pathname === '/history');
</script>

<!-- Always here, because screen readers only announce changes to a status they know about. -->
<div role="status">
	{#if waitingCount > 0 && unsentSetsOnScreen.count === 0}
		<p>{unsentSetsText(waitingCount)}</p>
	{/if}
	{#if refusedCount > 0 && !isOnHistory}
		<p>
			{refusedCount === 1 ? '1 set was refused' : `${refusedCount} sets were refused`} by the server.
			<a href={resolve('/history')}>See why</a>
		</p>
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

	a {
		display: inline-block;
		padding: var(--space-1) 0;
		color: var(--color-text);
	}
</style>
