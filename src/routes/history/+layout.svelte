<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();
</script>

<div class="screen">{@render children()}</div>

<style>
	.screen {
		display: flex;
		flex-direction: column;
		gap: var(--gap-sections);
		width: 100%;
		max-width: 32rem;
	}

	/* On a folding phone open on its side, it stays left of the fold. */
	:global(:root[data-layout='split']) .screen {
		max-width: calc(50vw - var(--room-left) - 2 * var(--page-side));
	}
</style>
