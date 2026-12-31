<script lang="ts">
	import '@fontsource-variable/dm-sans';
	import '../app.css';
	import { page } from '$app/state';
	import { setContext, type Snippet } from 'svelte';
	import BottomBar from '#lib/ui/BottomBar.svelte';
	import { hasNavigation } from '#lib/ui/navigation.ts';
	import { IS_PROPOSAL_WAITING } from '#lib/ui/NavLinks.svelte';
	import SideColumn from '#lib/ui/SideColumn.svelte';
	import Sidebar from '#lib/ui/Sidebar.svelte';

	import type { LayoutData } from './$types';

	// Tests draw the frame without any data.
	let { data, children }: { data?: LayoutData; children: Snippet } = $props();

	setContext(IS_PROPOSAL_WAITING, () => data?.hasWaitingProposal ?? false);

	let current = $derived(page.route.id);
	let navigation = $derived(hasNavigation(current));
</script>

<!-- Every layout has these same elements, and CSS picks which show, so folding remounts nothing. -->
<div class={['frame', { navigation }]}>
	{#if navigation}
		<Sidebar {current} />
	{/if}
	<div class="column">
		<main>
			{@render children()}
		</main>
		{#if navigation}
			<BottomBar {current} />
		{/if}
	</div>
	{#if navigation}
		<SideColumn {current} />
	{/if}
</div>

<style>
	.frame {
		display: flex;
		min-height: 100dvh;
	}

	.column {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		padding: var(--room-top) var(--room-right) 0 var(--room-left);
	}

	main {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: var(--gap-sections);
		padding: var(--space-3) var(--page-side) calc(var(--space-7) + var(--safe-bottom));
	}

	/* The bottom bar is over the home bar, where it shows. */
	@media (max-width: 767.98px) {
		:global(:root:not([data-layout='column'], [data-layout='split'])) .navigation main {
			padding-bottom: var(--space-7);
		}
	}

	@media (min-width: 768px) {
		/* The sidebar is already clear of the left-hand safe area. */
		:global(:where(:root:not([data-layout='split']))) .navigation .column {
			padding-left: 0;
		}

		:global(:where(:root:not([data-layout='split']))) main {
			padding: var(--space-5) 2rem calc(2rem + var(--safe-bottom));
		}
	}
</style>
