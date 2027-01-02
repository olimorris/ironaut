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
	}

	/* On a folding phone open on its side, it stays left of the fold. */
	:global(:root[data-layout='split']) .screen {
		max-width: calc(50vw - var(--room-left) - 2 * var(--page-side));
	}

	/* Narrower screens give it their whole width, so that its sections reach both edges. */
	@media (min-width: 768px) {
		:global(:where(:root:not([data-layout='split']))) .screen {
			max-width: 32rem;
		}
	}

	/* Room for the list and an opened workout side by side. */
	@media (min-width: 1000px) {
		:global(:where(:root:not([data-layout='split']))) .screen {
			max-width: 72rem;
		}
	}
</style>
