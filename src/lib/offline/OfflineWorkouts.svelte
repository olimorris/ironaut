<!-- The Workouts page without a connection, from what's on the device. -->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onWorkoutStorageChange, type WorkoutStorage } from '#lib/workout/storage.ts';
	import { savedTodayData, tryToStartWorkout } from '#lib/workout/today.ts';
	import Workouts from '#lib/workout/Workouts.svelte';
	import { openWorkouts, previewWorkout } from '#lib/workout/workouts.ts';
	import { connection } from './connection.svelte.ts';

	/** Only for a device that has downloaded something. */
	let { storage }: { storage: WorkoutStorage } = $props();

	let shown = $state.raw(untrack(readDevice));
	let problem = $state<string | null>(null);

	onMount(() => {
		const stopListening = onWorkoutStorageChange(() => (shown = readDevice()));
		return () => {
			stopListening();
			connection.keepPageOpen = false;
		};
	});

	function readDevice() {
		const saved = storage.readSavedData()!;
		return { saved, view: openWorkouts(storage, savedTodayData(storage)!, new Date()) };
	}

	const preview = (dayKey: string) =>
		previewWorkout(storage, shown.saved, shown.view.setupForNewWorkouts.setup, dayKey);

	function start(dayKey: string) {
		problem = tryToStartWorkout(storage, shown.view.setupForNewWorkouts, dayKey, new Date());
		if (problem === null) goto(resolve('/workout'));
	}

	/** An open preview would be lost if the page opened again because the connection returned. */
	function holdPage(isPreviewOpen: boolean) {
		problem = null;
		connection.keepPageOpen = isPreviewOpen;
	}
</script>

<Workouts
	view={shown.view}
	unit={shown.saved.weightUnit}
	{preview}
	{problem}
	onstart={start}
	onpreview={holdPage}
/>
