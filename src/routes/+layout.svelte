<script lang="ts">
	import '@fontsource-variable/archivo/wdth.css';
	import '@fontsource-variable/dm-sans';
	import '../app.css';
	import { beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, setContext, type Snippet } from 'svelte';
	import Connection from '#lib/offline/Connection.svelte';
	import OfflinePage from '#lib/offline/OfflinePage.svelte';
	import {
		START_FROM_NAVIGATION,
		StartFromNavigation
	} from '#lib/offline/start-from-navigation.svelte.ts';
	import WaitingSets from '#lib/offline/WaitingSets.svelte';
	import BottomBar from '#lib/ui/BottomBar.svelte';
	import Message from '#lib/ui/Message.svelte';
	import { hasNavigation, navLinks, pagesWithoutNavigation } from '#lib/ui/navigation.ts';
	import { IS_PROPOSAL_WAITING } from '#lib/ui/NavLinks.svelte';
	import SideColumn from '#lib/ui/SideColumn.svelte';
	import Sidebar from '#lib/ui/Sidebar.svelte';

	import type { LayoutData } from './$types';

	// Tests draw the frame without any data.
	let { data, children }: { data?: LayoutData; children: Snippet } = $props();

	setContext(IS_PROPOSAL_WAITING, () => data?.hasWaitingProposal ?? false);

	const start = new StartFromNavigation();
	setContext(START_FROM_NAVIGATION, start);
	beforeNavigate(() => start.beforeNavigate());
	onMount(() => start.watch());
	// Another page can have changed what's next, such as by starting a workout.
	$effect(() => {
		void page.url;
		start.refresh();
	});

	/** A page that can't be reached has no route, so it's worked out from the address. */
	function routeOfOfflinePage(path: string) {
		const routes = [...navLinks.map(({ href }) => href), ...pagesWithoutNavigation];
		// Route groups, such as `(auth)`, aren't in the address.
		return routes.find((route) => route.replace(/\/\([^)]+\)/, '') === path) ?? null;
	}

	let isUnreachable = $derived(page.error?.offline ?? false);
	let current = $derived(isUnreachable ? routeOfOfflinePage(page.url.pathname) : page.route.id);
	let navigation = $derived(hasNavigation(current));
</script>

<!-- Every layout has these same elements, and CSS picks which show, so folding remounts nothing. -->
<div class={['frame', { navigation }]}>
	{#if navigation}
		<Sidebar {current} />
	{/if}
	<div class="column">
		<Connection />
		<WaitingSets />
		<main>
			{#if isUnreachable}
				<OfflinePage />
			{:else}
				{@render children()}
			{/if}
		</main>
		{#if navigation}
			<BottomBar {current} />
		{/if}
	</div>
	{#if navigation}
		<SideColumn {current} />
	{/if}
</div>
<Message
	message={start.problem === null ? null : { text: start.problem, problem: true }}
	ondismiss={() => (start.problem = null)}
/>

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
		padding: var(--space-3) var(--page-side)
			calc(var(--space-7) + var(--safe-bottom) + var(--room-message));
	}

	/* The bottom bar is over the home bar, where it shows. Its Start stands above it. */
	@media (max-width: 767.98px) {
		:global(:root:not([data-layout='column'], [data-layout='split'])) .navigation main {
			padding-bottom: calc(var(--space-7) + var(--nav-raise) + var(--room-message));
		}
	}

	/*
	 * A workout on the one-page screen has its own bar, which takes the navigation's place. The
	 * elements stay, so the side strip's room does too. `div` makes this outrank their own styles.
	 */
	div.frame:has(:global(.workout-bar)) :global(:is(.sidebar, .bottom-bar, .side-column)) {
		display: none;
	}

	/* That bar is fixed over the foot of a phone's page. */
	@media (max-width: 767.98px) {
		:global(:root:not([data-layout='column'], [data-layout='split']))
			.frame:has(:global(.workout-bar))
			main {
			padding-bottom: calc(var(--room-bottom) + var(--space-5) + var(--room-message));
		}
	}

	/*
	 * Panes side by side scroll by themselves, so the frame is exactly as tall as the screen. Whatever
	 * is above the panes takes its height from them, and they never cover it.
	 */
	:global(:root[data-layout='split']) .frame:has(:global(.two-panes)) {
		height: 100dvh;
	}

	:global(:root[data-layout='split']) .column:has(:global(.two-panes)) {
		min-height: 0;
	}

	:global(:root[data-layout='split']) main:has(:global(.two-panes)) {
		min-height: 0;
		padding: 0;
		gap: 0;
	}

	/* Its messages start at the left, so that their words don't cross the fold. */
	:global(:root[data-layout='split']) .column > :global([role='status'] p) {
		text-align: left;
	}

	@media (min-width: 768px) {
		/* The sidebar is already clear of the left-hand safe area. */
		:global(:where(:root:not([data-layout='split']))) .navigation .column {
			padding-left: 0;
		}

		/* With no sidebar, nothing else keeps clear of the left-hand safe area. */
		:global(:where(:root:not([data-layout='split']))) .frame:has(:global(.workout-bar)) .column {
			padding-left: var(--room-left);
		}

		:global(:where(:root:not([data-layout='split']))) main {
			padding: var(--space-5) var(--page-side) calc(2rem + var(--safe-bottom));
		}
	}
</style>
