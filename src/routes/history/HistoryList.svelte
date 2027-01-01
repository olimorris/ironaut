<!-- The list of past workouts, with those that are still on this device. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ExercisePicker from '#lib/ui/ExercisePicker.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import {
		onWorkoutStorageChange,
		WorkoutStorage,
		type DeviceSession
	} from '#lib/workout/storage.ts';
	import { describeExtras, describeLift, formatDate } from './history-text.ts';
	import { listWorkouts, sendStateText, type HistoryListData } from './history-view.ts';
	import RefusedSets from './RefusedSets.svelte';

	let { data }: { data: HistoryListData } = $props();

	let storage = $derived(new WorkoutStorage(data.accountId));
	/** Empty until the page is in the browser, because the server can't read the device. */
	let onDevice = $state.raw<DeviceSession[]>([]);
	let view = $derived(listWorkouts(data, onDevice, storage));

	const readDevice = () => (onDevice = storage.readSessions());
	onMount(() => onWorkoutStorageChange(readDevice));
	$effect(() => void readDevice());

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
	<title>History - Ironaut</title>
</svelte:head>

<PageHeader title="History" />

<RefusedSets {storage} exercises={data.exercises} weightUnit={data.weightUnit} />

{#if !view.hasWorkouts}
	<p>No workouts yet.</p>
	<Button href="/" size="large">Go to Today</Button>
{:else}
	<div class="filter">
		<Button variant="outlined" onclick={() => (isPicking = true)}>
			{data.filterId ? 'Change exercise' : 'Filter by exercise'}
		</Button>
		{#if data.filterId}
			<Button variant="soft" href="/history">All exercises</Button>
		{/if}
	</div>

	{#if !data.filterId}
		<Card as="ul" rows>
			{#each view.workouts as workout (workout.id)}
				<li>
					<ListRow
						title={workout.dayName}
						detail={formatDate(workout.date)}
						lines={[
							workout.exerciseNames.join(', '),
							sendStateText(workout.sendState) ?? []
						].flat()}
						href="/history"
						query="/{workout.id}"
					/>
				</li>
			{/each}
		</Card>
	{:else}
		<h2>{view.filterName}</h2>
		{#each view.workouts as workout (workout.id)}
			<Card as="section" rows>
				<ListRow
					title={formatDate(workout.date)}
					detail={workout.dayName}
					href="/history"
					query="/{workout.id}"
				/>
				<ol>
					{#each workout.filteredSets as { set, sendState } (set.id)}
						<li>
							{describeLift(set, data.weightUnit)}
							<span class="extras">{describeExtras(set)}</span>
							<span class="extras">{sendStateText(sendState)}</span>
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
		exercises={view.doneExercises}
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
