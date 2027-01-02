<!-- The Workouts page without a connection, from what's on the device. -->
<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		accountToShowOffline,
		onWorkoutStorageChange,
		WorkoutStorage
	} from '#lib/workout/storage.ts';
	import { savedTodayData, tryToStartEmptyWorkout, tryToStartWorkout } from '#lib/workout/today.ts';
	import Workouts from '#lib/workout/Workouts.svelte';
	import { openWorkouts, previewWorkout } from '#lib/workout/workouts.ts';
	import { connection } from './connection.svelte.ts';

	interface Props {
		/** Drawn if nothing on this device can be shown, such as after signing out. */
		otherwise: Snippet;
	}

	let { otherwise }: Props = $props();

	let device = $state.raw(readDevice());
	let problem = $state<string | null>(null);

	onMount(() => {
		const stopListening = onWorkoutStorageChange(() => {
			const accountBefore = device?.storage.accountId;
			device = readDevice();
			// An open preview goes with the account it was for, without saying that it closed.
			if (device?.storage.accountId !== accountBefore) holdPage(false);
		});
		return () => {
			stopListening();
			connection.keepPageOpen = false;
		};
	});

	function readDevice() {
		const account = accountToShowOffline();
		if (account === null) return null;
		const storage = new WorkoutStorage(account);
		const saved = storage.readSavedData();
		const todayData = savedTodayData(storage);
		if (!saved || !todayData) return null;
		return { storage, saved, view: openWorkouts(storage, todayData, new Date()) };
	}

	function preview(dayKey: string) {
		if (!device) return [];
		const { storage, saved, view } = device;
		return previewWorkout(storage, saved, view.setupForNewWorkouts.setup, dayKey);
	}

	async function start(dayKey: string) {
		if (!device) return;
		const { storage, view } = device;
		problem = tryToStartWorkout(storage, view.setupForNewWorkouts, dayKey, new Date());
		if (problem !== null) return;
		await storage.savedOrWaitingForServer();
		await goto(resolve('/workout'));
	}

	async function startEmpty() {
		if (!device) return;
		const { storage, view } = device;
		problem = tryToStartEmptyWorkout(storage, view.setupForNewWorkouts, new Date());
		if (problem !== null) return;
		await storage.savedOrWaitingForServer();
		await goto(resolve('/workout'));
	}

	/** An open preview would be lost if the page opened again because the connection returned. */
	function holdPage(isPreviewOpen: boolean) {
		problem = null;
		connection.keepPageOpen = isPreviewOpen;
	}
</script>

{#if device}
	{#key device.storage.accountId}
		<Workouts
			view={device.view}
			unit={device.saved.weightUnit}
			{preview}
			{problem}
			onstart={start}
			onstartempty={startEmpty}
			onpreview={holdPage}
			isOffline
		/>
	{/key}
{:else}
	{@render otherwise()}
{/if}
