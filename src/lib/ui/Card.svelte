<!--
	A section of a page, for things that belong together. On a phone it runs from edge to edge, and on a
	desktop it's a flat panel inside the page's margins.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { SvelteHTMLElements } from 'svelte/elements';

	type Props = SvelteHTMLElements['section'] & {
		/** A `ul` needs `li`s in it. */
		as?: 'div' | 'section' | 'ul';
		/** Tighter above and below, for `ListRow`s and `row` fields, which have their own space. */
		rows?: boolean;
		children: Snippet;
	};

	let { as = 'div', rows = false, class: extra, children, ...rest }: Props = $props();
</script>

<svelte:element this={as} {...rest} class={['card', { rows }, extra]}>
	{@render children()}
</svelte:element>

<style>
	.card {
		margin: 0 calc(-1 * var(--section-bleed));
		padding: var(--space-3-5) var(--space-5);
		border-radius: var(--radius-section);
		background: var(--color-card);
		list-style: none;
	}

	.rows {
		padding: var(--space-1) var(--space-5);
	}

	/* Cards next to each other are closer than the other parts of a page. */
	:global(:is(main, .pane, .screen) > .card + .card) {
		margin-top: calc(var(--gap-cards) - var(--gap-sections));
	}

	/* Each `li` holds one row, which would otherwise be the last in it and lose its line. */
	ul.rows > :global(li:not(:last-child)) {
		border-bottom: 1px solid var(--color-line);
	}
</style>
