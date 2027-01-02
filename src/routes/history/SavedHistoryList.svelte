<!-- The list of past workouts, from what's on this device. -->
<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import {
		accountToShowOffline,
		onWorkoutStorageChange,
		WorkoutStorage
	} from '#lib/workout/storage.ts';
	import HistoryList from './HistoryList.svelte';
	import { savedHistoryList, type HistoryListData } from './history-view.ts';

	interface Props {
		/** The exercise to show, or null for all of them. */
		filterId: string | null;
		/** Drawn if there are no workouts on this device. */
		otherwise: Snippet;
	}

	let { filterId, otherwise }: Props = $props();

	let data = $state.raw<HistoryListData | null>(null);

	function readDevice() {
		const account = accountToShowOffline();
		data = account === null ? null : savedHistoryList(new WorkoutStorage(account), filterId);
	}

	onMount(() => onWorkoutStorageChange(readDevice));
	$effect(readDevice);
</script>

{#if data}
	<HistoryList {data} isOffline />
{:else}
	{@render otherwise()}
{/if}
