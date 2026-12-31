<!-- The layout of the 2FA pages: a title with a way back, then one column. -->
<script lang="ts">
	import type { PageRouteId } from '$app/types';
	import type { Snippet } from 'svelte';
	import Button from '#lib/ui/Button.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';

	interface Props {
		title: string;
		back: { href: PageRouteId; label: string };
		children: Snippet;
	}

	let { title, back: backLink, children }: Props = $props();
</script>

<PageHeader {title}>
	{#snippet back()}
		<Button variant="round" href={backLink.href} label={backLink.label}>
			<Icon name="left" size={22} />
		</Button>
	{/snippet}
</PageHeader>

<div class="body">{@render children()}</div>

<style>
	.body {
		display: flex;
		flex-direction: column;
		gap: var(--gap-sections);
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

		.small {
			font-size: var(--text-second);
		}

		section {
			display: flex;
			flex-direction: column;
			gap: var(--gap-cards);
			min-width: 0;
		}
	}
</style>
