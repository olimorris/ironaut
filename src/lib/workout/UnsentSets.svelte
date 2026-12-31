<!-- Says that some sets are only on this device. Draws nothing once the server has them all. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { unsentSetsOnScreen, unsentSetsText } from './unsent-sets.svelte.ts';

	let { count }: { count: number } = $props();

	// The layout says it on every page that doesn't.
	onMount(() => {
		unsentSetsOnScreen.count++;
		return () => void unsentSetsOnScreen.count--;
	});
</script>

<!-- Always here, because screen readers only announce changes to a status they know about. -->
<p role="status">{unsentSetsText(count) ?? ''}</p>

<style>
	p {
		margin: 0;
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	/* Leaves no gap in the page, and stays where screen readers can find it. */
	p:empty {
		position: absolute;
	}
</style>
