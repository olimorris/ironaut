<script lang="ts">
	import HistoryColumns from '../HistoryColumns.svelte';
	import HistoryWorkout from '../HistoryWorkout.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<HistoryColumns list={data.list} openId={data.session.id}>
	<HistoryWorkout {data} filterId={data.list.filterId} />
</HistoryColumns>
