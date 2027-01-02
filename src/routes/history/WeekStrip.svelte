<!-- The last seven days, ending today, with a circle on each day that had a workout. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import Card from '#lib/ui/Card.svelte';
	import { lastSevenDays, type ListedWorkout } from './history-view.ts';

	/** Every workout, newest first. */
	let { workouts }: { workouts: readonly ListedWorkout[] } = $props();

	/** Null until the page is in the browser, because only the device knows what day it is there. */
	let today = $state.raw<Date | null>(null);
	const readClock = () => (today = new Date());
	onMount(() => void readClock());

	/** Seven blanks until then, which take the same room. */
	let days = $derived(today ? lastSevenDays(workouts, today) : Array<null>(7).fill(null));
</script>

<!-- The page can be left open past midnight. -->
<svelte:document onvisibilitychange={readClock} />

<Card as="section">
	<h2 class="type-section-heading">Last 7 days</h2>
	<ol>
		{#each days as day, index (index)}
			<li>
				<span class="shown" aria-hidden="true">
					<span class="letter">{day?.letter ?? '\u00a0'}</span>
					<span class={['number', { trained: day?.shownName != null }]}>
						{day?.dayOfMonth ?? '\u00a0'}
					</span>
					<span class="name">{day?.shownName ?? '\u00a0'}</span>
				</span>
				{#if day}
					<span class="visually-hidden">{day.spoken}</span>
				{/if}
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
