<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onWorkoutStorageChange, WorkoutStorage } from '#lib/workout/storage.ts';
	import {
		openToday,
		receiveTodayData,
		tryToStartWorkout,
		type TodayView
	} from '#lib/workout/today.ts';
	import Button from '#lib/ui/Button.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Today from '#lib/workout/Today.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let storage = $derived(new WorkoutStorage(data.accountId));
	/** Undefined until the page is in the browser, because the server can't read the device. */
	let view = $state.raw<TodayView>();
	let problem = $state<string | null>(null);

	$effect(() => {
		const show = () => (view = openToday(storage, data, new Date()));
		receiveTodayData(storage, data);
		show();
		return onWorkoutStorageChange(show);
	});

	async function start(dayKey: string) {
		problem = tryToStartWorkout(storage, view!.setupForNewWorkouts, dayKey, new Date());
		if (problem !== null) return;
		await storage.savedOrWaitingForServer();
		await goto(resolve('/workout'));
	}
</script>

<svelte:head>
	<title>Today - Ironaut</title>
</svelte:head>

<PageHeader title="Today" />

{#if view}
	<Today {view} {problem} onstart={start} />
{/if}

<!-- A full page load, so that nothing of theirs stays in the browser's memory. -->
<form method="POST" action="?/signOut">
	<Button type="submit" variant="outlined">Sign out</Button>
</form>
