<!-- Today without a connection, from what's on the device. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import {
		accountToShowOffline,
		onWorkoutStorageChange,
		WorkoutStorage
	} from '#lib/workout/storage.ts';
	import Today from '#lib/workout/Today.svelte';
	import { openToday, savedTodayData, tryToStartWorkout } from '#lib/workout/today.ts';
	import UnsentSets from '#lib/workout/UnsentSets.svelte';
	import { isFormAction, openAgain } from './connection.svelte.ts';

	let device = $state.raw(readDevice());
	let problem = $state<string | null>(null);
	onMount(() => onWorkoutStorageChange(() => (device = readDevice())));

	/** Today's only form is the one that signs out. */
	let couldNotSignOut = $derived(isFormAction(page.url.search));

	function readDevice() {
		const account = accountToShowOffline();
		if (account === null) return null;
		const storage = new WorkoutStorage(account);
		const data = savedTodayData(storage);
		return {
			storage,
			/** Null when nothing has been downloaded yet. */
			view: data ? openToday(storage, data, new Date()) : null,
			hasWorkout: storage.readWorkout() !== undefined,
			unsentSetCount: storage
				.readSessions()
				.flatMap(({ sets }) => sets)
				.filter(({ isConfirmed }) => !isConfirmed).length
		};
	}

	function start(dayKey: string) {
		if (!device?.view) return;
		const { storage, view } = device;
		problem = tryToStartWorkout(storage, view.setupForNewWorkouts, dayKey, new Date());
		if (problem === null) goto(resolve('/workout'));
	}
</script>

<PageHeader title="Today" />

{#if couldNotSignOut}
	<WarningBox title="You're still signed in">
		<p>Signing out needs a connection.</p>
	</WarningBox>
{/if}

{#if device?.view}
	<Today view={device.view} {problem} onstart={start} />
{:else}
	<Card as="section">
		<h2>{device?.hasWorkout ? 'Workout in progress' : 'No workout in progress'}</h2>
		<p>Ironaut needs a connection once before you can do a workout on this device.</p>
		<Button size="large" onclick={() => openAgain(page.url)}>Try again</Button>
	</Card>
	<UnsentSets count={device?.unsentSetCount ?? 0} />
{/if}

<style>
	p {
		margin: 0;
	}

	h2 + p {
		margin-top: var(--space-1);
	}

	p + :global(.button) {
		margin-top: var(--space-3);
	}
</style>
