<!-- Says that some sets are only on this device. Draws nothing once the server has them all. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { unsentSetsOnScreen, unsentSetsText } from './unsent-sets.svelte.ts';

	interface Props {
		count: number;
		/**
		 * Keeps one line's height while there's nothing to say, so that nothing below moves. A second
		 * line hangs below that, so leave a gap of at least one line under it.
		 */
		holdsPlace?: boolean;
	}

	let { count, holdsPlace = false }: Props = $props();

	// The layout says it on every page that doesn't.
	onMount(() => {
		unsentSetsOnScreen.count++;
		return () => void unsentSetsOnScreen.count--;
	});
</script>

<!-- Always here, because screen readers only announce changes to a status they know about. -->
<p role="status" class={{ 'holds-place': holdsPlace }}>{unsentSetsText(count) ?? ''}</p>

<style>
	p {
		margin: 0;
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	/* Leaves no gap in the page, and stays where screen readers can find it. */
	p:empty:not(.holds-place) {
		position: absolute;
	}

	/* Not `min-height`: words that wrap, on a narrow screen or in large text, would move what's below. */
	.holds-place {
		height: 1lh;
	}
</style>
