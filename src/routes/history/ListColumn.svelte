<!-- The list of past workouts, with those that are still on this device. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ExercisePicker from '#lib/ui/ExercisePicker.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import {
		onWorkoutStorageChange,
		WorkoutStorage,
		type DeviceSession
	} from '#lib/workout/storage.ts';
	import { formatDate } from './history-text.ts';
	import { listWorkouts, sendStateText, type HistoryListData } from './history-view.ts';
	import Lift from './Lift.svelte';
	import RefusedSets from './RefusedSets.svelte';
	import SetLine from './SetLine.svelte';
	import WeekStrip from './WeekStrip.svelte';

	interface Props {
		data: HistoryListData;
		/** The workout that's open beside the list. */
		openId?: string;
		/** Whether the list is from what's on this device. */
		isOffline: boolean;
	}

	let { data, openId, isOffline }: Props = $props();

	let storage = $derived(new WorkoutStorage(data.accountId));
	/** Empty until the page is in the browser, because the server can't read the device. */
	let onDevice = $state.raw<DeviceSession[]>([]);
	let view = $derived(listWorkouts(data, onDevice, storage));

	const readDevice = () => (onDevice = storage.readSessions());
	onMount(() => onWorkoutStorageChange(readDevice));
	$effect(() => void readDevice());

	let isPicking = $state(false);
	let query = $state('');

	/** The query that keeps the list filtered when a workout is opened. */
	let filterQuery = $derived(data.filterId ? `?exercise=${encodeURIComponent(data.filterId)}` : '');

	function showExercise(id: string) {
		isPicking = false;
		query = '';
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- only the query is added
		goto(`${resolve('/history')}?exercise=${encodeURIComponent(id)}`);
	}
</script>

{#snippet heading(name: string, date: string)}
	<span class="heading">
		<span class="words">
			<span class="type-section-heading">{name}</span>
			<span class="quiet">{formatDate(date)}</span>
		</span>
		<Icon name="right" size={18} />
	</span>
{/snippet}

<!-- Beside an opened workout it only shows where there's room for both. -->
<div class={['list', { beside: openId !== undefined }]}>
	<RefusedSets {storage} exercises={data.exercises} weightUnit={data.weightUnit} />

	{#if !view.hasWorkouts}
		<p>No workouts yet.</p>
		<Button href="/" variant="soft" size="large">Go to Today</Button>
	{:else}
		{#if !data.filterId}
			<WeekStrip workouts={view.workouts} />
		{/if}

		<div class="filter">
			<Button variant="outlined" onclick={() => (isPicking = true)}>
				{data.filterId ? 'Change exercise' : 'Filter by exercise'}
			</Button>
			{#if data.filterId}
				<Button variant="soft" href="/history">All exercises</Button>
			{/if}
		</div>

		{#if data.filterId}
			<h2>{view.filterName}</h2>
		{/if}

		{#if view.workouts.length > 0}
			<ol class="workouts">
				{#each view.workouts as workout (workout.id)}
					<li>
						<Card class="workout">
							<!-- eslint-disable svelte/no-navigation-without-resolve -- only the query is added -->
							<a
								href={resolve('/history/[session]', { session: workout.id }) + filterQuery}
								aria-current={workout.id === openId ? 'page' : undefined}
							>
								{@render heading(workout.dayName, workout.date)}
								{#if !data.filterId}
									{#each workout.exercises as exercise (exercise.id)}
										<span class="top-set">
											<span class="name">{exercise.name}</span>
											{#if exercise.topSet}
												<Lift set={exercise.topSet} unit={data.weightUnit} />
											{/if}
										</span>
									{/each}
									{#if workout.sendState}
										<span class="quiet">{sendStateText(workout.sendState)}</span>
									{/if}
								{/if}
							</a>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
							{#if data.filterId}
								<ol class="sets">
									{#each workout.filteredSets as { set, sendState } (set.id)}
										<li><SetLine {set} unit={data.weightUnit} {sendState} /></li>
									{/each}
								</ol>
							{/if}
						</Card>
					</li>
				{/each}
			</ol>
		{:else}
			<p>No sets of this exercise.</p>
		{/if}
	{/if}

	{#if isOffline}
		<p class="quiet">Older workouts need a connection.</p>
	{/if}
</div>

<Panel bind:open={isPicking} title="Filter by exercise">
	<ExercisePicker
		exercises={view.doneExercises}
		bind:query
		onpick={(exercise) => showExercise(exercise.id)}
	/>
</Panel>

<style>
	.list {
		display: flex;
		flex-direction: column;
		gap: var(--gap-sections);
		min-width: 0;
	}

	.beside {
		display: none;
	}

	p {
		margin: 0;
	}

	ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.filter {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.workouts {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	/* The link fills its section, so that all of it can be tapped. */
	.workouts :global(.workout) {
		padding: 0;
	}

	.workouts :global(.workout:has([aria-current])) {
		background: var(--color-tint);
	}

	a {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3-5) var(--space-5);
		border-radius: var(--radius-section);
		color: var(--color-text);
		text-decoration: none;
		overflow-wrap: anywhere;
	}

	/* Inside the section, where its edges on a phone are the screen's. */
	a:focus-visible {
		outline-offset: -3px;
	}

	.heading,
	.top-set {
		display: flex;
		gap: var(--space-3);
	}

	.heading > :global(svg) {
		color: var(--color-quiet);
	}

	.words {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}

	.top-set {
		align-items: baseline;
		justify-content: space-between;
	}

	.name {
		min-width: 0;
	}

	.quiet {
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	.sets {
		margin: 0 var(--space-5) var(--space-1);
		container-type: inline-size;
	}

	.sets li {
		border-top: 1px solid var(--color-line);
	}

	@media (min-width: 1000px) {
		:global(:where(:root:not([data-layout='split']))) .list {
			display: flex;
			grid-column: 1;
		}
	}
</style>
