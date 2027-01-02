<!--
	Two parts of a page. On a folding phone open on its side they're side by side, meet at the fold and
	scroll separately. In every other layout they're one column, `first` then `second`.

	Side by side they fill the page under anything the frame puts above it, such as a message about the
	connection, so everything on a page that uses this goes in one of them.
	They're the same elements in every layout, so folding loses nothing typed.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let { first, second }: { first: Snippet; second: Snippet } = $props();
</script>

<div class="two-panes">
	<div class="pane">{@render first()}</div>
	<div class="pane">{@render second()}</div>
</div>

<style>
	.two-panes,
	.pane {
		display: flex;
		flex-direction: column;
		gap: var(--gap-sections);
		min-width: 0;
	}

	:global(:root[data-layout='split']) .two-panes {
		flex: 1;
		min-height: 0;
		display: grid;
		/* The first pane ends at the middle of the screen, not of the space beside the strip. */
		grid-template-columns: calc(50vw - var(--room-left)) minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr);
		gap: 0;
	}

	:global(:root[data-layout='split']) .pane {
		/* Or absolutely positioned content, such as hidden text, escapes it and stretches the page. */
		position: relative;
		padding: var(--space-3) var(--space-5)
			calc(var(--space-7) + var(--room-bottom) + var(--room-message));
		overflow-y: auto;
		overscroll-behavior: contain;
		scroll-padding: var(--space-3) 0 var(--room-bottom);
	}
</style>
