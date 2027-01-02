<!--
	The load picture, on the screen's one hero area. It isn't a component a setup can list: the
	renderer draws it above the weight control (see the ADR for T141).
-->
<script lang="ts">
	import LoadPicture from '../load-picture/LoadPicture.svelte';
	import type { WorkoutValues } from './types.ts';

	let { values }: { values: WorkoutValues } = $props();
</script>

{#if values.load}
	<div class="load-band">
		<LoadPicture {...values.load} unit={values.unit} size="large" />
	</div>
{/if}

<style>
	/* No padding at the sides, so the bar starts at the screen's edge. */
	.load-band {
		margin: 0 calc(-1 * var(--section-bleed));
		padding: var(--space-4) 0 var(--space-3);
		overflow: clip;
		border-radius: var(--radius-section);
		background: var(--color-hero);
		text-align: center;
	}

	.load-band :global(.load-picture) {
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.load-band :global(p) {
		max-width: 100%;
		padding: 0 var(--space-5);
		overflow-wrap: anywhere;
	}

	/*
	 * The collar and plates sit in the middle, with the bar still reaching the left edge. The 20px is
	 * how much longer the bar is before the collar than after the plates.
	 */
	.load-band :global(.barbell) {
		align-self: stretch;
	}

	.load-band :global(.barbell)::after {
		content: '';
		flex: 1 1 20px;
	}

	.load-band :global(.barbell .before-collar) {
		flex-grow: 1;
	}
</style>
