<!-- The Workouts page. Its editors are in `edit/`. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { connection } from '#lib/offline/connection.svelte.ts';
	import { removeWorkout, setWorkoutStyle, type WorkoutStyle } from '#lib/setup/edit/index.ts';
	import Notice from '#lib/ui/Notice.svelte';
	import { onWorkoutStorageChange, WorkoutStorage } from '#lib/workout/storage.ts';
	import {
		receiveTodayData,
		toTodaySessions,
		tryToStartEmptyWorkout,
		tryToStartWorkout
	} from '#lib/workout/today.ts';
	import Workouts, { type WorkoutEditing } from '#lib/workout/Workouts.svelte';
	import { openWorkouts, previewWorkout, type WorkoutsView } from '#lib/workout/workouts.ts';
	import { lastChange } from './last-change.svelte.ts';
	import { send } from './send.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let storage = $derived(new WorkoutStorage(data.accountId));
	/** Undefined until the page is in the browser, because the server can't read the device. */
	let view = $state.raw<WorkoutsView>();
	let problem = $state<string | null>(null);

	/** Undefined if the setup can't be edited. */
	let setupToEdit = $derived('setup' in data.editing ? data.editing : undefined);

	let change = $derived(lastChange.current);
	let changeProblem = $state<string | null>(null);
	let isRestoring = false;
	let isSwitching = $state(false);

	$effect(() => {
		const todayData = { ...data, sessions: toTodaySessions(data.history) };
		const show = () => (view = openWorkouts(storage, todayData, new Date()));
		receiveTodayData(storage, todayData);
		show();
		return onWorkoutStorageChange(show);
	});

	// A message about the last change goes when the page does.
	onMount(() => dismiss);

	// `view` is read so that an open preview follows the device as the cards do.
	const preview = (dayKey: string) =>
		previewWorkout(storage, data, view!.setupForNewWorkouts.setup, dayKey);

	async function start(dayKey: string) {
		problem = tryToStartWorkout(storage, view!.setupForNewWorkouts, dayKey, new Date());
		if (problem !== null) return;
		await storage.savedOrWaitingForServer();
		await goto(resolve('/workout'));
	}

	async function startEmpty() {
		problem = tryToStartEmptyWorkout(storage, view!.setupForNewWorkouts, new Date());
		if (problem !== null) return;
		await storage.savedOrWaitingForServer();
		await goto(resolve('/workout'));
	}

	function dismiss() {
		lastChange.current = null;
		changeProblem = null;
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
		lastChange.current = {
			text: `Removed ${setup.programme.days[workoutKey].name}`,
			undoRevision: result.reply.undoRevision
		};
		return null;
	}

	async function switchScreen(style: WorkoutStyle) {
		// A second tap before the first is answered would find the setup already changed.
		if (!setupToEdit || isSwitching) return;
		const { setup, revision } = setupToEdit;
		isSwitching = true;
		dismiss();
		const result = await send<{ undoRevision: number }>('save', {
			setup: JSON.stringify(setWorkoutStyle(setup, style)),
			openedRevision: String(revision)
		});
		if (!('problem' in result) || result.isOutOfDate) await invalidateAll();
		isSwitching = false;
		if ('problem' in result) {
			changeProblem = result.isOutOfDate
				? 'Not switched, because your setup had changed. This is the latest, so try again.'
				: result.problem;
			return;
		}
		lastChange.current = {
			text: 'Switched the workout screen',
			undoRevision: result.reply.undoRevision
		};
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
		lastChange.current = { text: 'Restored the setup you had before' };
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
			remove,
			switchScreen,
			isSwitching
		} satisfies WorkoutEditing;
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
	onstartempty={startEmpty}
	onpreview={() => (problem = null)}
	editing={setupToEdit && editingFor(setupToEdit)}
	whyNotEditable="Your setup can't be edited, because this version of Ironaut can't read its format."
	isOffline={connection.isOffline}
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
