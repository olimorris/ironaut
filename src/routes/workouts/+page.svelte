<!--
	The Workouts page and its editors. `?add`, `?edit=<workout key>` and `?order` open an editor at the
	same address, so that the back button closes it.
-->
<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { connection } from '#lib/offline/connection.svelte.ts';
	import { removeWorkout } from '#lib/setup/edit/index.ts';
	import Notice from '#lib/ui/Notice.svelte';
	import { onWorkoutStorageChange, WorkoutStorage } from '#lib/workout/storage.ts';
	import { receiveTodayData, toTodaySessions, tryToStartWorkout } from '#lib/workout/today.ts';
	import Workouts, { type WorkoutEditing } from '#lib/workout/Workouts.svelte';
	import { openWorkouts, previewWorkout, type WorkoutsView } from '#lib/workout/workouts.ts';
	import OrderEditor from './OrderEditor.svelte';
	import { send } from './send.ts';
	import WorkoutEditor from './WorkoutEditor.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let storage = $derived(new WorkoutStorage(data.accountId));
	/** Undefined until the page is in the browser, because the server can't read the device. */
	let view = $state.raw<WorkoutsView>();
	let problem = $state<string | null>(null);

	let query = $derived(page.url.searchParams);
	let isEditorOpen = $derived(query.has('add') || query.has('edit') || query.has('order'));
	/** Undefined if the setup can't be edited. */
	let setupToEdit = $derived('setup' in data.editing ? data.editing : undefined);

	/** What was last saved or removed, with the revision that undoes it. */
	let change = $state<{ text: string; undoRevision?: number } | null>(null);
	let changeProblem = $state<string | null>(null);
	let isRestoring = false;

	$effect(() => {
		const todayData = { ...data, sessions: toTodaySessions(data.history) };
		const show = () => (view = openWorkouts(storage, todayData, new Date()));
		receiveTodayData(storage, todayData);
		show();
		return onWorkoutStorageChange(show);
	});

	// A message about the last change doesn't belong in an editor.
	$effect(() => {
		if (isEditorOpen) dismiss();
	});

	// `view` is read so that an open preview follows the device as the cards do.
	const preview = (dayKey: string) =>
		previewWorkout(storage, data, view!.setupForNewWorkouts.setup, dayKey);

	function start(dayKey: string) {
		problem = tryToStartWorkout(storage, view!.setupForNewWorkouts, dayKey, new Date());
		if (problem === null) goto(resolve('/workout'));
	}

	function dismiss() {
		change = null;
		changeProblem = null;
	}

	async function closeEditor(saved: { name?: string; undoRevision: number } | null) {
		// They may have left while it was saving.
		if (isEditorOpen) {
			await goto(resolve('/workouts'), { replaceState: true, invalidateAll: true });
		}
		if (!saved) return;
		const text = saved.name === undefined ? 'Saved the order.' : `Saved ${saved.name}.`;
		change = { text, undoRevision: saved.undoRevision };
	}

	/** Returns why the workout wasn't removed, or null once it has been. */
	async function remove(workoutKey: string): Promise<string | null> {
		if (!setupToEdit) return null;
		const { setup, revision } = setupToEdit;
		const removed = removeWorkout(setup, workoutKey);
		if ('problem' in removed) return removed.problem;

		dismiss();
		const result = await send<{ undoRevision: number }>('save', {
			setup: JSON.stringify(removed.setup),
			openedRevision: String(revision)
		});
		if ('problem' in result) {
			if (!result.isOutOfDate) return result.problem;
			await invalidateAll();
			return 'Not removed, because your setup had changed. This is the latest, so try again.';
		}
		await invalidateAll();
		change = {
			text: `Removed ${setup.programme.days[workoutKey].name}.`,
			undoRevision: result.reply.undoRevision
		};
		return null;
	}

	async function undo() {
		// A second tap before the first is answered would restore twice.
		if (isRestoring || change?.undoRevision === undefined) return;
		isRestoring = true;
		changeProblem = null;
		const result = await send('restore', { revision: String(change.undoRevision) });
		isRestoring = false;
		if ('problem' in result) {
			changeProblem = result.problem;
			return;
		}
		await invalidateAll();
		change = { text: 'Restored the setup you had before.' };
	}

	function editingFor({ setup, hasWaitingProposal }: NonNullable<typeof setupToEdit>) {
		return {
			workoutKeys: new Set(Object.keys(setup.programme.days)),
			hasWaitingProposal,
			isOffline: connection.isOffline,
			whyKept: (workoutKey: string) => {
				const removed = removeWorkout(setup, workoutKey);
				return 'problem' in removed ? removed.problem : null;
			},
			remove
		} satisfies WorkoutEditing;
	}
</script>

<svelte:head>
	<title>Workouts - Ironaut</title>
</svelte:head>

{#if isEditorOpen && setupToEdit}
	{#key page.url.search}
		{#if query.has('order')}
			<OrderEditor
				editing={setupToEdit}
				hasWorkoutInProgress={view !== undefined && view.dayInProgress !== null}
				onsaved={closeEditor}
			/>
		{:else}
			<WorkoutEditor
				editing={setupToEdit}
				workoutKey={query.get('edit')}
				exercises={data.exercises}
				hasWorkoutInProgress={view !== undefined && view.dayInProgress !== null}
				onsaved={closeEditor}
			/>
		{/if}
	{/key}
{:else}
	<Workouts
		{view}
		unit={data.weightUnit}
		{preview}
		{problem}
		onstart={start}
		onpreview={() => (problem = null)}
		editing={setupToEdit && editingFor(setupToEdit)}
		whyNotEditable="Your setup can't be edited, because this version of Ironaut can't read its format."
	/>
	<Notice
		change={change && {
			text: change.text,
			undo: change.undoRevision === undefined ? undefined : undo
		}}
		problem={changeProblem}
		offline={connection.isOffline}
		ondismiss={dismiss}
	/>
{/if}
