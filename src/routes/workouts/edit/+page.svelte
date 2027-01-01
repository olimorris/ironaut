<!--
	The editors: `?workout=<key>` edits a workout, `?order` changes the order, and `?add` makes a new
	workout. They aren't part of the Workouts page, because `Connection.svelte` loads that again in the
	background. If that failed, an error page would replace the editor and lose what was typed.
-->
<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onWorkoutStorageChange, WorkoutStorage } from '#lib/workout/storage.ts';
	import { lastChange } from '../last-change.svelte.ts';
	import OrderEditor from './OrderEditor.svelte';
	import WorkoutEditor from './WorkoutEditor.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let query = $derived(page.url.searchParams);

	/** False until the page is in the browser, because the server can't read the device. */
	let hasWorkoutInProgress = $state(false);
	$effect(() => {
		const storage = new WorkoutStorage(data.accountId);
		const readDevice = () => (hasWorkoutInProgress = storage.readWorkout() !== undefined);
		readDevice();
		return onWorkoutStorageChange(readDevice);
	});

	async function close(saved: { name?: string; undoRevision: number } | null) {
		// They may have left while it was saving.
		if (page.route.id === '/workouts/edit') {
			await goto(resolve('/workouts'), { replaceState: true, invalidateAll: true });
		} else if (page.route.id === '/workouts') {
			await invalidateAll();
		}
		const isShowingWorkouts = page.route.id === '/workouts' && !page.error;
		if (!saved || !isShowingWorkouts) return;
		const text = saved.name === undefined ? 'Saved the order' : `Saved ${saved.name}`;
		lastChange.current = { text, undoRevision: saved.undoRevision };
	}
</script>

<svelte:head>
	<title>Edit workouts - Ironaut</title>
</svelte:head>

{#key page.url.search}
	{#if query.has('order')}
		<OrderEditor editing={data.editing} {hasWorkoutInProgress} onsaved={close} />
	{:else}
		<WorkoutEditor
			editing={data.editing}
			workoutKey={query.get('workout')}
			exercises={data.exercises}
			{hasWorkoutInProgress}
			onsaved={close}
		/>
	{/if}
{/key}
