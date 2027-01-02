<script lang="ts">
	import HistoryWorkout from '../HistoryWorkout.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<HistoryWorkout {data} list={data.list} />
