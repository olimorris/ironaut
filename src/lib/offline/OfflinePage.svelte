<!-- Shown in place of a page that can't be loaded: Today, Workouts, the workout in progress, History, or
	what needs a connection. Setup keeps its links to Workouts and Settings. -->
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
	import BackToSetup from '../../routes/setups/BackToSetup.svelte';
	import SetupLinks from '../../routes/setups/SetupLinks.svelte';
	import HistoryScreen from '../../routes/history/+layout.svelte';
	import OfferScreen from '../../routes/workouts/offer/OfferScreen.svelte';
	import { openAgain } from './connection.svelte.ts';
	import { offlineMessage } from './needs-connection.ts';
	import OfflineToday from './OfflineToday.svelte';
	import OfflineWorkout from './OfflineWorkout.svelte';
	import OfflineWorkouts from './OfflineWorkouts.svelte';
	import { workoutsStarted } from './start-from-navigation.svelte.ts';

	let path = $derived(page.url.pathname);
	let { title, message } = $derived(offlineMessage(path));

	/** Pages that open from Setup. */
	let isUnderSetup = $derived(path === '/workouts' || path === '/settings');

	/** The workout's ID on the page for one past workout. */
	let pastWorkoutId = $derived(path.match(/^\/history\/([^/]+)$/)?.[1]);

	/** History has nothing coral of its own, because the navigation has the coral Start. */
	let mainButton = $derived<'filled' | 'soft'>(
		path === '/history' || pastWorkoutId ? 'soft' : 'filled'
	);

	/** Goes up to look for a workout again. */
	let timesLookedAgain = $state(0);

	/**
	 * Not read again once there is one, so that a workout stays open once it has been. Only Start in the
	 * navigation moves on, to the new workout that it makes.
	 */
	let workoutToOpen = $derived.by(() => {
		void timesLookedAgain;
		void workoutsStarted.count;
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

	// The page can open before slow storage has been read.
	onMount(() =>
		onWorkoutStorageChange(() => {
			if (!isWorkoutOpen) timesLookedAgain++;
		})
	);
</script>

<svelte:head>
	<title>{path === '/' ? 'Today' : title} - Ironaut</title>
</svelte:head>

{#snippet backToSetup()}
	<BackToSetup />
{/snippet}

{#snippet needsConnection()}
	<PageHeader {title} back={isUnderSetup ? backToSetup : undefined} />
	{#if path === '/setups'}
		<SetupLinks />
	{/if}
	<p>
		{#if workoutToOpen === 'none in progress'}
			There's no workout in progress. Start one from Today.
		{:else}
			{message}
		{/if}
	</p>
	<div class="buttons">
		<Button variant={mainButton} size="large" onclick={() => openAgain(page.url)}>Try again</Button>
		<Button variant="soft" size="large" href="/">Go to Today</Button>
	</div>
{/snippet}

{#if path === '/'}
	<OfflineToday />
{:else if path === '/workouts'}
	<OfflineWorkouts otherwise={needsConnection} />
{:else if path === '/workouts/offer'}
	{#key page.url.search}
		<OfferScreen id={page.url.searchParams.get('id')} />
	{/key}
{:else if path === '/history'}
	<HistoryScreen>
		<SavedHistoryList
			filterId={page.url.searchParams.get('exercise')}
			otherwise={needsConnection}
		/>
	</HistoryScreen>
{:else if pastWorkoutId}
	<HistoryScreen>
		<SavedHistoryWorkout
			sessionId={pastWorkoutId}
			filterId={page.url.searchParams.get('exercise')}
			otherwise={needsConnection}
		/>
	</HistoryScreen>
{:else if workoutToOpen !== null && typeof workoutToOpen === 'object'}
	{#key workoutToOpen.workout.session.id}
		<OfflineWorkout {...workoutToOpen} />
	{/key}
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
