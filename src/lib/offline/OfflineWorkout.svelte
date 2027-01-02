<!-- The workout in progress, opened from what's on the device. It stays open when the connection returns. -->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { WorkoutData } from '#lib/workout/active-workout.svelte.ts';
	import { offerIdOf, openInProgress } from '#lib/workout/in-progress.ts';
	import {
		onWorkoutStorageChange,
		type WorkoutInProgress,
		type WorkoutStorage
	} from '#lib/workout/storage.ts';
	import Workout from '../../routes/workout/Workout.svelte';
	import { connection } from './connection.svelte.ts';

	interface Props {
		storage: WorkoutStorage;
		workout: WorkoutInProgress;
		data: WorkoutData;
	}

	let { storage, workout, data }: Props = $props();

	const opened = untrack(() => openInProgress(storage, workout, data));

	onMount(() => {
		connection.keepPageOpen = true;
		const stopListening = onWorkoutStorageChange(() => opened.refresh());
		return () => {
			stopListening();
			connection.keepPageOpen = false;
		};
	});

	$effect(() => {
		if (!opened.isFinished) return;
		const offerId = offerIdOf(opened);
		void goto(resolve(offerId ? `/workouts/offer?id=${offerId}` : '/'));
	});
</script>

<Workout workout={opened} />
