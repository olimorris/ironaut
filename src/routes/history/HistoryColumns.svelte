<!--
	History's two parts: the list, and an opened workout. Where there's room they're side by side.
	Elsewhere they're separate screens. Both are the same elements at every size, so that changing the
	layout loses nothing typed.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import type { HistoryListData } from './history-view.ts';
	import ListColumn from './ListColumn.svelte';

	interface Props {
		/** Null if there's no list to show. */
		list: HistoryListData | null;
		/** The workout that `children` draws. */
		openId?: string;
		isOffline?: boolean;
		/** The opened workout. */
		children?: Snippet;
	}

	let { list, openId, isOffline = false, children }: Props = $props();

	let isOpened = $derived(openId !== undefined);
</script>

<div class={['columns', { opened: isOpened }]}>
	<div class="top">
		{#if isOpened}
			<!-- The opened workout's name is this page's main heading. -->
			<h2 class="type-screen-title">History</h2>
		{:else}
			<PageHeader title="History" />
		{/if}
	</div>

	{#if list}
		<ListColumn data={list} {openId} {isOffline} />
	{/if}

	<div class="detail">
		{#if children}
			<!-- Made again for each workout, so that an edit or undo never carries over to the next one. -->
			{#key openId}
				{@render children()}
			{/key}
		{:else}
			<p>Pick a workout to see its sets.</p>
		{/if}
	</div>
</div>

<style>
	.columns,
	.detail {
		display: flex;
		flex-direction: column;
		gap: var(--gap-sections);
		min-width: 0;
	}

	.opened .top,
	.columns:not(.opened) .detail {
		display: none;
	}

	p {
		margin: 0;
		color: var(--color-quiet);
	}

	@media (min-width: 1000px) {
		:global(:where(:root:not([data-layout='split']))) .columns {
			display: grid;
			grid-template-columns: 20rem minmax(0, 1fr);
			align-items: start;
		}

		:global(:where(:root:not([data-layout='split']))) .columns .top {
			display: block;
			grid-column: 1 / -1;
		}

		/* With no workouts there's none to pick. */
		:global(:where(:root:not([data-layout='split']))) .columns:has(:global(.workouts)) .detail {
			display: flex;
			grid-column: 2;
		}

		:global(:where(:root:not([data-layout='split']))) .columns.opened .detail {
			display: flex;
			grid-column: 2;
		}
	}
</style>
