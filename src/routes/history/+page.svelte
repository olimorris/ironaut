<script lang="ts">
	import HistoryList from './HistoryList.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<HistoryList {data} />
