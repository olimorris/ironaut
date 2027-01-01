<!-- Shown in place of a page that can't be loaded: Today, Workouts, the workout in progress, History, or
	what needs a connection. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Button from '#lib/ui/Button.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import {
		accountToShowOffline,
		onWorkoutStorageChange,
		WorkoutStorage
	} from '#lib/workout/storage.ts';
	import SavedHistoryList from '../../routes/history/SavedHistoryList.svelte';
	import SavedHistoryWorkout from '../../routes/history/SavedHistoryWorkout.svelte';
	import HistoryScreen from '../../routes/history/+layout.svelte';
	import { openAgain } from './connection.svelte.ts';
	import { offlineMessage } from './needs-connection.ts';
	import OfflineToday from './OfflineToday.svelte';
	import OfflineWorkout from './OfflineWorkout.svelte';
	import OfflineWorkouts from './OfflineWorkouts.svelte';

	let path = $derived(page.url.pathname);
	let { title, message } = $derived(offlineMessage(path));

	/** The workout's ID on the page for one past workout. */
	let pastWorkoutId = $derived(path.match(/^\/history\/([^/]+)$/)?.[1]);

	/** Goes up to look for a workout again. */
	let timesLookedAgain = $state(0);

	/** Not read again once there is one, so that a workout stays open once it has been. */
	let workoutToOpen = $derived.by(() => {
		void timesLookedAgain;
		if (path !== '/workout') return null;
		const account = accountToShowOffline();
		if (account === null) return null;
		const storage = new WorkoutStorage(account);
		const workout = storage.readWorkout();
		const data = storage.readSavedData();
		if (!workout) return 'none in progress';
		return data ? { storage, workout, data } : null;
	});
	let isWorkoutOpen = $derived(workoutToOpen !== null && typeof workoutToOpen === 'object');

	/** Where to show Workouts from. Null if nothing has been downloaded. */
	let workoutsStorage = $derived.by(() => {
		void timesLookedAgain;
		if (path !== '/workouts') return null;
		const account = accountToShowOffline();
		if (account === null) return null;
		const storage = new WorkoutStorage(account);
		return storage.readSavedData() ? storage : null;
	});

	// The page can open before slow storage has been read.
	onMount(() =>
		onWorkoutStorageChange(() => {
			if (!isWorkoutOpen && !workoutsStorage) timesLookedAgain++;
		})
	);
</script>

<svelte:head>
	<title>{path === '/' ? 'Today' : title} - Ironaut</title>
</svelte:head>

{#snippet needsConnection()}
	<PageHeader {title} />
	<p>
		{#if workoutToOpen === 'none in progress'}
			There's no workout in progress. Start one from Today.
		{:else}
			{message}
		{/if}
	</p>
	<div class="buttons">
		<Button size="large" onclick={() => openAgain(page.url)}>Try again</Button>
		<Button variant="soft" size="large" href="/">Go to Today</Button>
	</div>
{/snippet}

{#if path === '/'}
	<OfflineToday />
{:else if workoutsStorage}
	<OfflineWorkouts storage={workoutsStorage} />
{:else if path === '/history'}
	<HistoryScreen>
		<SavedHistoryList
			filterId={page.url.searchParams.get('exercise')}
			otherwise={needsConnection}
		/>
	</HistoryScreen>
{:else if pastWorkoutId}
	<HistoryScreen>
		<SavedHistoryWorkout sessionId={pastWorkoutId} otherwise={needsConnection} />
	</HistoryScreen>
{:else if workoutToOpen !== null && typeof workoutToOpen === 'object'}
	<OfflineWorkout {...workoutToOpen} />
{:else}
	{@render needsConnection()}
{/if}

<style>
	p {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.buttons {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		width: 100%;
		max-width: 24rem;
	}
</style>
