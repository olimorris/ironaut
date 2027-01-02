<!-- The screen with one past workout. Changes to its sets are saved on this device, then sent. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { WorkoutSet } from '#lib/history/index.ts';
	import { connection } from '#lib/offline/connection.svelte.ts';
	import { sendWaiting } from '#lib/offline/send.ts';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import { editable } from '#lib/ui/number.ts';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import { fieldNumber } from '#lib/weight.ts';
	import {
		onWorkoutStorageChange,
		WorkoutStorage,
		type DeviceSession
	} from '#lib/workout/storage.ts';
	import { formatDate } from './history-text.ts';
	import {
		openHistoryWorkout,
		type HistoryListData,
		type HistoryWorkoutData
	} from './history-view.ts';
	import HistoryColumns from './HistoryColumns.svelte';
	import SetLine from './SetLine.svelte';
	import { readTypedSet } from './typed-set.ts';

	interface Props {
		data: HistoryWorkoutData;
		/** The list shown beside it where there's room. */
		list: HistoryListData | null;
		isOffline?: boolean;
	}

	let { data, list, isOffline = false }: Props = $props();

	let storage = $derived(new WorkoutStorage(data.accountId));
	/** Empty until the page is in the browser, because the server can't read the device. */
	let onDevice = $state.raw<DeviceSession[]>([]);
	let workout = $derived(openHistoryWorkout(data, onDevice, storage));

	const readDevice = () => (onDevice = storage.readSessions());
	onMount(() => onWorkoutStorageChange(readDevice));
	$effect(() => void readDevice());

	let isEditing = $state(false);
	/** Kept after the panel closes, so that it doesn't empty while closing. */
	let editedSet = $state.raw<WorkoutSet>();
	let weight = $state('');
	let fullReps = $state('');
	let partialReps = $state('');
	let restPauseReps = $state('');
	let isWarmup = $state(false);
	let reachedFailure = $state(false);

	/** What's wrong with the panel's form, by field name. */
	let problems = $state<Record<string, string>>({});
	let formProblem = $state('');

	let change = $state.raw<{ text: string; undo: () => void } | null>(null);
	let undoProblem = $state<string | null>(null);

	function startEditing(set: WorkoutSet) {
		editedSet = set;
		weight = editable(fieldNumber(set.weightKg, data.weightUnit));
		fullReps = String(set.fullReps);
		partialReps = String(set.partialReps);
		restPauseReps = String(set.restPauseReps);
		isWarmup = set.isWarmup;
		reachedFailure = set.reachedFailure;
		problems = {};
		formProblem = '';
		isEditing = true;
	}

	/** Saves a change on the device and sends it. Returns why it couldn't, or null if it did. */
	function keepChange(save: () => void): string | null {
		try {
			save();
		} catch (error) {
			console.error("Couldn't save the change on this device", error);
			return "This device couldn't save the change. Free up some space on it, or leave private browsing, then try again.";
		}
		void sendWaiting();
		return null;
	}

	/** Makes a change from the panel. The panel stays open, with what was typed, if it couldn't. */
	function changeFromPanel(text: string, previous: WorkoutSet, save: () => void) {
		formProblem = keepChange(save) ?? '';
		if (formProblem) return;
		isEditing = false;
		undoProblem = null;
		change = { text, undo: () => putBack(previous) };
	}

	function putBack(previous: WorkoutSet) {
		undoProblem = keepChange(() => storage.editSet(data.session, previous, new Date()));
		if (!undoProblem) change = null;
	}

	function correct(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		event.preventDefault();
		if (!editedSet) return;
		const previous = editedSet;
		const typed = readTypedSet(new FormData(event.currentTarget), previous, data.weightUnit);
		problems = 'problems' in typed ? typed.problems : {};
		if ('problems' in typed) return;
		const { value } = typed;
		changeFromPanel('Set saved', previous, () => storage.editSet(data.session, value, new Date()));
	}

	function remove(event: SubmitEvent) {
		event.preventDefault();
		if (!editedSet) return;
		const removed = editedSet;
		const leavesOtherSets = workout.setCount > 1;
		changeFromPanel('Set removed', removed, () =>
			storage.removeSet(data.session, removed, new Date(), { leavesOtherSets })
		);
	}

	// Opening the page again when the connection returns would lose what's typed.
	$effect(() => {
		connection.keepPageOpen = isEditing;
		return () => (connection.keepPageOpen = false);
	});

	function dismiss() {
		change = null;
		undoProblem = null;
	}
</script>

<svelte:head>
	<title>{data.dayName}, {formatDate(data.session.date)} - Ironaut</title>
</svelte:head>

<HistoryColumns {list} openId={data.session.id} {isOffline}>
	<div class="title">
		<PageHeader title={data.dayName}>
			{#snippet back()}
				<Button
					variant="round"
					href="/history"
					query={list?.filterId ? `?exercise=${encodeURIComponent(list.filterId)}` : ''}
					label="Back to history"
				>
					<Icon name="left" />
				</Button>
			{/snippet}
		</PageHeader>
		<p>{formatDate(data.session.date)}</p>
	</div>

	<div class="exercises">
		{#each workout.exercises as exercise (exercise.key)}
			<Card as="section" rows>
				<h2 class="type-section-heading">{exercise.name}</h2>
				<ul>
					{#each exercise.sets as set, index (set.id)}
						<li>
							<SetLine {set} unit={data.weightUnit} sendState={workout.sendStateOfSet(set.id)}>
								{#snippet end()}
									<Button
										variant="outlined"
										aria-label="Edit set {index + 1} of {exercise.name}"
										onclick={() => startEditing(set)}
									>
										Edit
									</Button>
								{/snippet}
							</SetLine>
						</li>
					{/each}
				</ul>
			</Card>
		{:else}
			<p>This workout has no sets.</p>
		{/each}
	</div>
</HistoryColumns>

<Panel bind:open={isEditing} title="Edit set">
	<form method="POST" action="?/correct" onsubmit={correct}>
		<input type="hidden" name="setId" value={editedSet?.id} />
		<input type="hidden" name="unit" value={data.weightUnit} />
		<div>
			<TextField
				variant="row"
				label="Weight"
				unit={data.weightUnit}
				name="weight"
				inputmode="decimal"
				autocomplete="off"
				bind:value={weight}
				error={problems.weightKg}
			/>
			<TextField
				variant="row"
				label="Full reps"
				name="fullReps"
				inputmode="numeric"
				autocomplete="off"
				bind:value={fullReps}
				error={problems.fullReps}
			/>
			<TextField
				variant="row"
				label="Partial reps"
				name="partialReps"
				inputmode="numeric"
				autocomplete="off"
				bind:value={partialReps}
				error={problems.partialReps}
			/>
			<TextField
				variant="row"
				label="Rest-pause reps"
				name="restPauseReps"
				inputmode="numeric"
				autocomplete="off"
				bind:value={restPauseReps}
				error={problems.restPauseReps}
			/>
		</div>
		<label><input type="checkbox" name="isWarmup" bind:checked={isWarmup} /> Warm-up</label>
		<label>
			<input type="checkbox" name="reachedFailure" bind:checked={reachedFailure} />
			Reached failure
		</label>
		<p class="problem" role="alert">{formProblem}</p>
		<Button type="submit" size="large">Save</Button>
	</form>
	<form method="POST" action="?/remove" onsubmit={remove}>
		<input type="hidden" name="setId" value={editedSet?.id} />
		<Button type="submit" variant="delete" size="large">Remove set</Button>
	</form>
</Panel>

<Notice {change} problem={undoProblem} ondismiss={dismiss} />

<style>
	p {
		margin: 0;
		color: var(--color-quiet);
	}

	.exercises {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	.exercises :global(.card) {
		min-width: 0;
		container-type: inline-size;
	}

	h2 {
		padding-top: var(--space-3);
		overflow-wrap: anywhere;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li + li {
		border-top: 1px solid var(--color-line);
	}

	form {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	label {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: var(--tap);
	}

	input[type='checkbox'] {
		width: 1.25rem;
		height: 1.25rem;
		accent-color: var(--color-main);
	}

	.problem {
		color: var(--color-danger);
		font-weight: 600;
	}

	.problem:empty {
		display: none;
	}

	@media (min-width: 1000px) {
		/* The list is beside it, so there's nothing to go back to. */
		:global(:where(:root:not([data-layout='split']))) .title :global(header > .back) {
			display: none;
		}

		:global(:where(:root:not([data-layout='split']))) .exercises {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			align-items: start;
			gap: var(--space-3);
		}

		/* Two columns leave each section little room. */
		:global(:where(:root:not([data-layout='split']))) .exercises :global(.card) {
			padding-inline: var(--space-3);
		}
	}
</style>
