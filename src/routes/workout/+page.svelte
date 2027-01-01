<script lang="ts">
	import { untrack } from 'svelte';
	import { goto, preloadData } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ActiveWorkout } from '#lib/workout/active-workout.svelte.ts';
	import { sendWaitingSets } from '#lib/workout/send.ts';
	import { onWorkoutStorageChange, WorkoutStorage } from '#lib/workout/storage.ts';
	import Workout from './Workout.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** Undefined until the page is in the browser, and null when no workout is in progress. */
	let workout = $state.raw<ActiveWorkout | null>();

	$effect(() => {
		const storage = new WorkoutStorage(data.accountId);
		let opened = untrack(() => openWorkout(storage));
		workout = opened;
		return onWorkoutStorageChange(() => {
			if (opened) return opened.refresh();
			// The page can open before slow storage has been read.
			workout = opened = openWorkout(storage);
		});
	});

	function openWorkout(storage: WorkoutStorage): ActiveWorkout | null {
		const stored = storage.readWorkout();
		if (!stored) return null;
		return new ActiveWorkout(storage, stored, data, () => sendWaitingSets(storage));
	}

	$effect(() => {
		if (workout?.isFinished) showToday();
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
	<Workout {workout} />
{/if}
