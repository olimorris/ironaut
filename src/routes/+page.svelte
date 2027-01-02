<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { connection } from '#lib/offline/connection.svelte.ts';
	import { onWorkoutStorageChange, WorkoutStorage } from '#lib/workout/storage.ts';
	import {
		receiveTodayData,
		tryToStartEmptyWorkout,
		tryToStartWorkout
	} from '#lib/workout/today.ts';
	import {
		openTodayScreen,
		toPastList,
		toTodayData,
		type TodayScreen
	} from '#lib/workout/today/screen.ts';
	import Button from '#lib/ui/Button.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Today from '#lib/workout/Today.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let storage = $derived(new WorkoutStorage(data.accountId));
	/** Undefined until the page is in the browser, because the server can't read the device. */
	let view = $state.raw<TodayScreen>();
	let problem = $state<string | null>(null);

	function show() {
		view = openTodayScreen(storage, data, toPastList(data), new Date());
	}

	$effect(() => {
		receiveTodayData(storage, toTodayData(data));
		show();
		return onWorkoutStorageChange(show);
	});

	async function startWith(start: () => string | null) {
		problem = start();
		if (problem !== null) return;
		await storage.savedOrWaitingForServer();
		await goto(resolve('/workout'));
	}

	const start = (dayKey: string) =>
		startWith(() => tryToStartWorkout(storage, view!.setupForNewWorkouts, dayKey, new Date()));

	const startEmpty = () =>
		startWith(() => tryToStartEmptyWorkout(storage, view!.setupForNewWorkouts, new Date()));
</script>

<svelte:head>
	<title>Today - Ironaut</title>
</svelte:head>

<!-- The page can be left open past midnight. -->
<svelte:document onvisibilitychange={show} />

{#if view}
	<Today
		{view}
		{problem}
		isChangeWaiting={data.hasWaitingProposal && !connection.isOffline}
		onstart={start}
		onstartempty={startEmpty}
	/>
{:else}
	<PageHeader title="Today" />
{/if}

<!-- A full page load, so that nothing of theirs stays in the browser's memory. -->
<form method="POST" action="?/signOut">
	<Button type="submit" variant="outlined">Sign out</Button>
</form>
