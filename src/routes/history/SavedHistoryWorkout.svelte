<!-- One past workout, from what's on this device. -->
<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import {
		accountToShowOffline,
		onWorkoutStorageChange,
		WorkoutStorage
	} from '#lib/workout/storage.ts';
	import HistoryColumns from './HistoryColumns.svelte';
	import HistoryWorkout from './HistoryWorkout.svelte';
	import {
		savedHistoryList,
		savedHistoryWorkout,
		type HistoryListData,
		type HistoryWorkoutData
	} from './history-view.ts';

	interface Props {
		sessionId: string;
		/** The exercise that the list beside it shows, or null for all of them. */
		filterId: string | null;
		/** Drawn if the workout isn't on this device. */
		otherwise: Snippet;
	}

	let { sessionId, filterId, otherwise }: Props = $props();

	let data = $state.raw<HistoryWorkoutData | null>(null);
	let list = $state.raw<HistoryListData | null>(null);

	function readDevice() {
		const account = accountToShowOffline();
		const storage = account === null ? null : new WorkoutStorage(account);
		const found = storage && savedHistoryWorkout(storage, sessionId);
		list = storage && savedHistoryList(storage, filterId);
		// Once it's open it stays open, so that removing its last set can be undone.
		const shown = untrack(() => data);
		const isSameWorkout = shown?.session.id === sessionId && shown.accountId === account;
		if (found || !isSameWorkout) data = found;
	}

	onMount(() => onWorkoutStorageChange(readDevice));
	$effect(readDevice);
</script>

{#if data}
	<HistoryColumns {list} openId={data.session.id} isOffline>
		<HistoryWorkout {data} {filterId} />
	</HistoryColumns>
{:else}
	{@render otherwise()}
{/if}
