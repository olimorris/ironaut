<!-- One past workout, from what's on this device. -->
<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import {
		accountToShowOffline,
		onWorkoutStorageChange,
		WorkoutStorage
	} from '#lib/workout/storage.ts';
	import HistoryWorkout from './HistoryWorkout.svelte';
	import { savedHistoryWorkout, type HistoryWorkoutData } from './history-view.ts';

	interface Props {
		sessionId: string;
		/** Drawn if the workout isn't on this device. */
		otherwise: Snippet;
	}

	let { sessionId, otherwise }: Props = $props();

	let data = $state.raw<HistoryWorkoutData | null>(null);

	function readDevice() {
		const account = accountToShowOffline();
		const found =
			account === null ? null : savedHistoryWorkout(new WorkoutStorage(account), sessionId);
		// Once it's open it stays open, so that removing its last set can be undone.
		const shown = untrack(() => data);
		const isSameWorkout = shown?.session.id === sessionId && shown.accountId === account;
		if (found || !isSameWorkout) data = found;
	}

	onMount(() => onWorkoutStorageChange(readDevice));
	$effect(readDevice);
</script>

{#if data}
	<HistoryWorkout {data} />
{:else}
	{@render otherwise()}
{/if}
