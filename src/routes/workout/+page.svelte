<script lang="ts">
	import { untrack } from 'svelte';
	import { goto, preloadData } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { workoutsStarted } from '#lib/offline/start-from-navigation.svelte.ts';
	import { openInProgress, type WorkoutOnScreen } from '#lib/workout/in-progress.ts';
	import { onWorkoutStorageChange, WorkoutStorage } from '#lib/workout/storage.ts';
	import Workout from './Workout.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** Undefined until the page is in the browser, and null when no workout is in progress. */
	let workout = $state.raw<WorkoutOnScreen | null>();

	// So that new data for the same account doesn't reopen the workout, which would lose the Finish screen.
	let accountId = $derived(data.accountId);

	$effect(() => {
		const storage = new WorkoutStorage(accountId);
		// Start in the navigation can make a new workout while this page still shows the last one.
		void workoutsStarted.count;
		let opened = untrack(() => openWorkout(storage));
		workout = opened;
		return onWorkoutStorageChange(() => {
			if (opened) return opened.refresh();
			// The page can open before slow storage has been read.
			workout = opened = openWorkout(storage);
		});
	});

	function openWorkout(storage: WorkoutStorage): WorkoutOnScreen | null {
		const stored = storage.readWorkout();
		if (!stored) return null;
		return openInProgress(storage, stored, data);
	}

	$effect(() => {
		// A workout with a working set done has the Finish screen to show instead.
		if (workout?.isFinished && workout.summary === null) void showToday();
	});

	/** Without a connection Today can't load, so this page stays and says that the workout is done. */
	async function showToday() {
		const today = resolve('/');
		const { type } = await preloadData(today);
		if (type === 'loaded') await goto(today);
	}
</script>

<svelte:head>
	<title>Workout - Ironaut</title>
</svelte:head>

{#if workout !== undefined}
	{#key workout}
		<Workout {workout} />
	{/key}
{/if}
