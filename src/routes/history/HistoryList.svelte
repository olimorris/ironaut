<!-- The screen with the list of past workouts. -->
<script lang="ts">
	import HistoryColumns from './HistoryColumns.svelte';
	import type { HistoryListData } from './history-view.ts';

	let { data, isOffline = false }: { data: HistoryListData; isOffline?: boolean } = $props();
</script>

<svelte:head>
	<title>History - Ironaut</title>
</svelte:head>

<HistoryColumns list={data} {isOffline} />
