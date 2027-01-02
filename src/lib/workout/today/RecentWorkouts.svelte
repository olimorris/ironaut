<!-- The latest workouts, each with a link to it in History. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Card from '#lib/ui/Card.svelte';
	import type { TodayScreen } from './screen.ts';

	let { workouts }: { workouts: TodayScreen['recent'] } = $props();
</script>

<Card as="section" rows>
	<h2 class="type-section-heading">Recent workouts</h2>
	{#if workouts.length === 0}
		<p>No workouts yet.</p>
	{:else}
		<ul>
			{#each workouts as workout (workout.id)}
				<li>
					<a href={resolve('/history/[session]', { session: workout.id })}>
						<span class="name">{workout.dayName}</span>
						<span class="date">{workout.date}</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</Card>

<style>
	h2 {
		padding: var(--space-3) 0 var(--space-2);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		border-top: 1px solid var(--color-line);
	}

	a {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-height: var(--height-row);
		color: var(--color-text);
		text-decoration: none;
	}

	.name {
		min-width: 0;
		font-weight: 700;
		overflow-wrap: anywhere;
	}

	.date,
	p {
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	p {
		margin: 0;
		padding-bottom: var(--space-3);
	}
</style>
