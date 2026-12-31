<!-- Shown in place of a page that can't be loaded: Today, the workout in progress, History, or what needs a
	connection. -->
<script lang="ts">
	import { page } from '$app/state';
	import Button from '#lib/ui/Button.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import { accountToShowOffline, WorkoutStorage } from '#lib/workout/storage.ts';
	import SavedHistoryList from '../../routes/history/SavedHistoryList.svelte';
	import SavedHistoryWorkout from '../../routes/history/SavedHistoryWorkout.svelte';
	import HistoryScreen from '../../routes/history/+layout.svelte';
	import { openAgain } from './connection.svelte.ts';
	import { offlineMessage } from './needs-connection.ts';
	import OfflineToday from './OfflineToday.svelte';
	import OfflineWorkout from './OfflineWorkout.svelte';

	let path = $derived(page.url.pathname);
	let { title, message } = $derived(offlineMessage(path));

	/** The workout's ID on the page for one past workout. */
	let pastWorkoutId = $derived(path.match(/^\/history\/([^/]+)$/)?.[1]);

	/** Read once for each page, so that a workout stays open once it has been. */
	let workoutToOpen = $derived.by(() => {
		if (path !== '/workout') return null;
		const account = accountToShowOffline();
		if (account === null) return null;
		const storage = new WorkoutStorage(account);
		const workout = storage.readWorkout();
		const data = storage.readSavedData();
		if (!workout) return 'none in progress';
		return data ? { storage, workout, data } : null;
	});
</script>

<svelte:head>
	<title>{path === '/' ? 'Today' : title} · Ironaut</title>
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
