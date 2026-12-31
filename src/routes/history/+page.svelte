<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ExercisePicker from '#lib/ui/ExercisePicker.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { describeExtras, describeLift, formatDate } from './history-text.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let isPicking = $state(false);
	let query = $state('');

	function showExercise(id: string) {
		isPicking = false;
		query = '';
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- only the query is added
		goto(`${resolve('/history')}?exercise=${encodeURIComponent(id)}`);
	}
</script>

<svelte:head>
	<title>History · Ironaut</title>
</svelte:head>

<PageHeader title="History" />

{#if !data.hasWorkouts}
	<p>No workouts yet.</p>
	<Button href="/" size="large">Go to Today</Button>
{:else}
	<div class="filter">
		<Button variant="outlined" onclick={() => (isPicking = true)}>
			{data.filter ? 'Change exercise' : 'Filter by exercise'}
		</Button>
		{#if data.filter}
			<Button variant="soft" href="/history">All exercises</Button>
		{/if}
	</div>

	{#if !data.filter}
		<Card as="ul" rows>
			{#each data.workouts as workout (workout.id)}
				<li>
					<ListRow
						title={workout.dayName}
						detail={formatDate(workout.date)}
						lines={[workout.exerciseNames.join(', ')]}
						href="/history"
						query="/{workout.id}"
					/>
				</li>
			{/each}
		</Card>
	{:else}
		<h2>{data.filter.name}</h2>
		{#each data.workouts as workout (workout.id)}
			<Card as="section" rows>
				<ListRow
					title={formatDate(workout.date)}
					detail={workout.dayName}
					href="/history"
					query="/{workout.id}"
				/>
				<ol>
					{#each workout.filteredSets as set (set.id)}
						<li>
							{describeLift(set, data.weightUnit)}
							<span class="extras">{describeExtras(set)}</span>
						</li>
					{/each}
				</ol>
			</Card>
		{:else}
			<p>No sets of this exercise.</p>
		{/each}
	{/if}
{/if}

<Panel bind:open={isPicking} title="Filter by exercise">
	<ExercisePicker
		exercises={data.exercises}
		bind:query
		onpick={(exercise) => showExercise(exercise.id)}
	/>
</Panel>

<style>
	p {
		margin: 0;
	}

	.filter {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	ol {
		margin: 0;
		padding: var(--space-2) 0;
		list-style: none;
	}

	ol li {
		padding: var(--space-1) 0;
	}

	.extras {
		display: block;
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	.extras:empty {
		display: none;
	}
</style>
