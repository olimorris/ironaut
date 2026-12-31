<!-- The workout in progress, opened from what's on the device. It stays open when the connection returns. -->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ActiveWorkout, type WorkoutData } from '#lib/workout/active-workout.svelte.ts';
	import { sendWaitingSets } from '#lib/workout/send.ts';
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

	const opened = untrack(
		() => new ActiveWorkout(storage, workout, data, () => sendWaitingSets(storage))
	);

	onMount(() => {
		connection.keepPageOpen = true;
		const stopListening = onWorkoutStorageChange(() => opened.refresh());
		return () => {
			stopListening();
			connection.keepPageOpen = false;
		};
	});

	$effect(() => {
		if (opened.isFinished) void goto(resolve('/'));
	});
</script>

<Workout workout={opened} />
