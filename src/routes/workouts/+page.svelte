<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onWorkoutStorageChange, WorkoutStorage } from '#lib/workout/storage.ts';
	import { receiveTodayData, toTodaySessions, tryToStartWorkout } from '#lib/workout/today.ts';
	import Workouts from '#lib/workout/Workouts.svelte';
	import { openWorkouts, previewWorkout, type WorkoutsView } from '#lib/workout/workouts.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let storage = $derived(new WorkoutStorage(data.accountId));
	/** Undefined until the page is in the browser, because the server can't read the device. */
	let view = $state.raw<WorkoutsView>();
	let problem = $state<string | null>(null);

	$effect(() => {
		const todayData = { ...data, sessions: toTodaySessions(data.history) };
		const show = () => (view = openWorkouts(storage, todayData, new Date()));
		receiveTodayData(storage, todayData);
		show();
		return onWorkoutStorageChange(show);
	});

	// `view` is read so that an open preview follows the device as the cards do.
	const preview = (dayKey: string) =>
		previewWorkout(storage, data, view!.setupForNewWorkouts.setup, dayKey);

	function start(dayKey: string) {
		problem = tryToStartWorkout(storage, view!.setupForNewWorkouts, dayKey, new Date());
		if (problem === null) goto(resolve('/workout'));
	}
</script>

<svelte:head>
	<title>Workouts - Ironaut</title>
</svelte:head>

<Workouts
	{view}
	unit={data.weightUnit}
	{preview}
	{problem}
	onstart={start}
	onpreview={() => (problem = null)}
/>
