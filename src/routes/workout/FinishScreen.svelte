<!-- What changed in the workout that has just finished. It only reports: the workout is already saved. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { FinishSummary } from '#lib/workout/finish-summary.ts';
	import UnsentSets from '#lib/workout/UnsentSets.svelte';
	import Button from '#lib/ui/Button.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';

	let { summary, unsentSetCount }: { summary: FinishSummary; unsentSetCount: number } = $props();

	// The workout can have been finished at the foot of a long page.
	onMount(() => window.scrollTo(0, 0));
</script>

<div class="finish">
	<div>
		<PageHeader title={summary.title} />
		<p class="quiet">{summary.subtitle}</p>
		<UnsentSets count={unsentSetCount} />
	</div>

	<table>
		<thead>
			<tr class="type-secondary">
				<th scope="col">Exercise</th>
				<th scope="col" class="number">Today ({summary.unit})</th>
				<th scope="col" class="number">Next time ({summary.unit})</th>
			</tr>
		</thead>
		<tbody>
			{#each summary.rows as row (row.key)}
				<tr>
					<th scope="row">
						{row.name}
						{#if row.equipmentName}
							<span class="quiet type-secondary">{row.equipmentName}</span>
						{/if}
						<span class="quiet type-secondary">{row.comparison}</span>
					</th>
					<td class="number">{row.today}</td>
					<td class="number type-list-target">{row.next}</td>
				</tr>
			{/each}
		</tbody>
	</table>

	{#if summary.offer}
		<div class="offer">
			<p>Not saved to your setup yet.</p>
			<Button
				variant="outlined"
				size="large"
				href="/workouts/offer"
				query={`?id=${summary.offer.id}`}
			>
				{summary.offer.label}
			</Button>
		</div>
	{/if}

	<div class="leave">
		<Button size="large" href="/">Go to Today</Button>
	</div>
</div>

<style>
	.finish,
	.offer,
	.leave {
		display: flex;
		flex-direction: column;
	}

	/* As tall as the page, so that the button is at the bottom even after a short workout. */
	.finish {
		flex: 1;
		gap: var(--gap-sections);
		width: 100%;
	}

	.offer {
		gap: var(--space-3);
	}

	.leave {
		margin-top: auto;
	}

	/* On a folding phone open on its side, it stays left of the fold. */
	:global(:root[data-layout='split']) .finish {
		max-width: calc(50vw - var(--room-left) - 2 * var(--page-side));
	}

	@media (min-width: 768px) {
		:global(:where(:root:not([data-layout='split']))) .finish {
			max-width: 32rem;
		}
	}

	p {
		margin: 0;
	}

	.quiet {
		color: var(--color-quiet);
	}

	table {
		width: 100%;
		border-collapse: collapse;
	}

	th,
	td {
		padding: var(--space-3) 0 var(--space-3) var(--space-3);
		border-bottom: 1px solid var(--color-line);
		text-align: left;
		vertical-align: baseline;
	}

	th {
		font-weight: 400;
		overflow-wrap: anywhere;
	}

	tr > :first-child {
		padding-left: 0;
	}

	thead th {
		color: var(--color-quiet);
		vertical-align: bottom;
		/* The headings wrap between words, never in one. */
		overflow-wrap: normal;
	}

	tbody span {
		display: block;
	}

	.number {
		text-align: right;
	}

	td.number {
		white-space: nowrap;
	}
</style>
