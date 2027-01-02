<!-- Monday to Sunday of last week, with a circle on each day that had a workout. -->
<script lang="ts">
	import Card from '#lib/ui/Card.svelte';
	import type { StripDay } from '../../../routes/history/history-view.ts';

	let { days }: { days: readonly StripDay[] } = $props();
</script>

<Card as="section">
	<h2 class="type-section-heading">Last week</h2>
	<ol>
		{#each days as day (day.date)}
			<li>
				<span class="shown" aria-hidden="true">
					<span class="letter">{day.letter}</span>
					<span class={['number', { trained: day.shownName !== null }]}>{day.dayOfMonth}</span>
					<span class="name">{day.shownName ?? '\u00a0'}</span>
				</span>
				<span class="visually-hidden">{day.spoken}</span>
			</li>
		{/each}
	</ol>
</Card>

<style>
	ol {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: var(--space-1);
		margin: var(--space-2) 0 0;
		padding: 0;
		list-style: none;
		text-align: center;
	}

	li {
		position: relative;
		min-width: 0;
	}

	.shown {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-1);
		font-size: var(--text-tiny);
		font-weight: 600;
	}

	.letter {
		color: var(--color-quiet);
	}

	.number {
		display: grid;
		place-items: center;
		width: 2.25rem;
		max-width: 100%;
		aspect-ratio: 1;
		border-radius: var(--radius-round);
		font-size: var(--text-body);
		font-weight: 700;
	}

	.trained {
		background: var(--color-text);
		color: var(--color-card);
	}

	/* A long name is cut short. A screen reader still gets all of it. */
	.name {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
