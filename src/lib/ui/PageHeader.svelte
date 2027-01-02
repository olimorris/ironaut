<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		/** The button back, before the title. */
		back?: Snippet;
		/** What's at the end of the line. */
		actions?: Snippet;
	}

	let { title, back, actions }: Props = $props();
</script>

<header>
	{#if back}
		<div class="back">{@render back()}</div>
	{/if}
	<h1 class="type-screen-title">{title}</h1>
	{@render actions?.()}
</header>

<style>
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1);
		min-height: var(--tap);
	}

	/* The icon lines up with the page's edge, not the space around it that can be tapped. */
	.back {
		display: flex;
		margin-left: calc(-1 * var(--space-2));
	}

	/*
	 * A title too long for the space beside a button moves to its own line. Only a word wider than
	 * that whole line is broken.
	 */
	h1 {
		flex: 1;
		max-width: 100%;
		overflow-wrap: break-word;
	}
</style>
