<!--
	The layout of the Connections page and the one that approves an app: a title with a way back, one
	column, and on a phone the main buttons kept in view at the foot.
-->
<script lang="ts">
	import type { PageRouteId } from '$app/types';
	import type { Snippet } from 'svelte';
	import Button from '#lib/ui/Button.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';

	interface Props {
		/** The page writes its own when it's left out. */
		title?: string;
		back?: { href: PageRouteId; label: string };
		children: Snippet;
		/** Two buttons side by side. Only for a page without the app's navigation. */
		foot?: Snippet;
	}

	let { title, back: backLink, children, foot }: Props = $props();
</script>

<div class={['screen', { 'with-foot': foot }]}>
	{#if title}
		<PageHeader {title} back={backLink && backButton} />
	{/if}
	<div class="body">{@render children()}</div>
	{#if foot}
		<div class="foot">{@render foot()}</div>
	{/if}
</div>

{#snippet backButton()}
	{#if backLink}
		<Button variant="round" href={backLink.href} label={backLink.label}>
			<Icon name="left" size={22} />
		</Button>
	{/if}
{/snippet}

<style>
	.screen {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: var(--gap-sections);
		width: 100%;
	}

	.body {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
		min-width: 0;
	}

	.body :global {
		p {
			margin: 0;
			overflow-wrap: anywhere;
		}

		.quiet {
			color: var(--color-quiet);
		}

		section {
			display: flex;
			flex-direction: column;
			gap: var(--gap-cards);
			min-width: 0;
		}

		/* A card inside a card is already clear of its sides. */
		.card .card {
			margin: 0;
			padding-inline: 0;
		}

		ul.list {
			margin: 0;
			padding: 0;
			list-style: none;
		}

		ul.list > li:not(:last-child) {
			border-bottom: 1px solid var(--color-line);
		}
	}

	/* The foot has the space for the home bar itself, so the page's own isn't needed. */
	.with-foot {
		margin-bottom: calc(-1 * (var(--space-7) + var(--safe-bottom)));
	}

	/* A field that's scrolled to isn't left behind the foot, and nor is what's wrong with it. */
	.with-foot :global(:is(input, .field)) {
		scroll-margin-bottom: 8rem;
	}

	.foot {
		position: sticky;
		bottom: 0;
		z-index: 1;
		display: grid;
		grid-auto-columns: minmax(0, 1fr);
		grid-auto-flow: column;
		gap: var(--space-2);
		margin: auto calc(-1 * var(--page-side)) 0;
		padding: var(--space-3) var(--page-side)
			max(var(--space-3), calc(var(--safe-bottom) + var(--space-2)));
		border-top: 1px solid var(--color-line);
		background: var(--color-card);
	}

	/* On a folding phone open on its side, it stays left of the fold. */
	:global(:root[data-layout='split']) .screen {
		max-width: calc(50vw - var(--room-left) - 2 * var(--page-side));
	}

	@media (min-width: 768px) {
		:global(:where(:root:not([data-layout='split']))) .screen {
			max-width: 32rem;
		}

		/* It has no navigation beside it, so it goes in the middle. */
		:global(:where(:root:not([data-layout='split']))) .with-foot {
			margin: 0 auto;
		}

		:global(:where(:root:not([data-layout='split']))) .foot {
			position: static;
			margin: 0;
			padding: 0;
			border: 0;
			background: none;
		}
	}
</style>
