<!-- Today without a connection: the workout in progress, or that starting one needs a connection. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import { isWorkoutComplete } from '#lib/workout/progress.ts';
	import {
		accountToShowOffline,
		onWorkoutStorageChange,
		WorkoutStorage
	} from '#lib/workout/storage.ts';
	import UnsentSets from '#lib/workout/UnsentSets.svelte';
	import { isFormAction, openAgain } from './connection.svelte.ts';

	let view = $state.raw(readDevice());
	onMount(() => onWorkoutStorageChange(() => (view = readDevice())));

	/** Today's only form is the one that signs out. */
	let couldNotSignOut = $derived(isFormAction(page.url.search));

	function readDevice() {
		const account = accountToShowOffline();
		if (account === null) return { dayInProgress: null, unsentSetCount: 0 };

		const storage = new WorkoutStorage(account);
		const workout = storage.readWorkout();
		const setsDone = workout ? storage.readSets(workout.session.id).map(({ set }) => set) : [];
		const isInProgress = workout !== undefined && !isWorkoutComplete(workout, setsDone);
		return {
			dayInProgress: isInProgress
				? workout.setup.programme.days[workout.session.setupDay].name
				: null,
			unsentSetCount: storage
				.readSessions()
				.flatMap(({ sets }) => sets)
				.filter(({ isConfirmed }) => !isConfirmed).length
		};
	}
</script>

<PageHeader title="Today" />

{#if couldNotSignOut}
	<WarningBox title="You're still signed in">
		<p>Signing out needs a connection.</p>
	</WarningBox>
{/if}

{#if view.dayInProgress !== null}
	<Card as="section">
		<p class="label">In progress</p>
		<h2>{view.dayInProgress}</h2>
		<Button size="large" href="/workout">Continue workout</Button>
	</Card>
{:else}
	<Card as="section">
		<h2>No workout in progress</h2>
		<p>Starting a workout needs a connection.</p>
		<Button size="large" onclick={() => openAgain(page.url)}>Try again</Button>
	</Card>
{/if}

<UnsentSets count={view.unsentSetCount} />

<style>
	p {
		margin: 0;
	}

	.label {
		color: var(--color-quiet);
		font-size: var(--text-label);
		font-weight: 600;
	}

	h2 + p {
		margin-top: var(--space-1);
	}

	h2 + :global(.button),
	p + :global(.button) {
		margin-top: var(--space-3);
	}
</style>
