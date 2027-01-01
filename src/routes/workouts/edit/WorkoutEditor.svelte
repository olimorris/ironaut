<!-- Edits one workout, or makes a new one. Nothing changes until Save. -->
<script lang="ts">
	import { untrack } from 'svelte';
	import type { Exercise } from '#lib/exercises/index.ts';
	import type { SetupToEdit } from '#lib/server/setups/index.ts';
	import Button from '#lib/ui/Button.svelte';
	import ExercisePicker, { type PickableExercise } from '#lib/ui/ExercisePicker.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import Stepper from '#lib/ui/Stepper.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import {
		buildSetup,
		findDraftProblems,
		newDraftExercise,
		openDraft,
		type DraftExercise
	} from './draft.ts';
	import { askBeforeLeaving } from './leaving.ts';
	import ReorderList from './ReorderList.svelte';
	import SaveBar from './SaveBar.svelte';
	import { send } from '../send.ts';

	interface Props {
		editing: SetupToEdit;
		/** Null to make a new workout. */
		workoutKey: string | null;
		exercises: readonly (PickableExercise & Exercise)[];
		hasWorkoutInProgress: boolean;
		/** Called with the revision to restore to undo the save, or with nothing if nothing changed. */
		onsaved: (saved: { name: string; undoRevision: number } | null) => void;
	}

	let { editing, workoutKey, exercises, hasWorkoutInProgress, onsaved }: Props = $props();

	// Taken once: new data from the server must not replace what's typed, and saving checks that
	// the setup is still the one that was opened.
	const { setup: opened, revision, usedWorkoutKeys } = untrack(() => editing);
	const key = untrack(() => workoutKey);
	const isMissing = key !== null && !Object.hasOwn(opened.programme.days, key);

	const draft = $state(openDraft(opened, isMissing ? null : key));
	const openedJson = JSON.stringify(draft);
	let isDirty = $derived(JSON.stringify(draft) !== openedJson);

	let nextId = draft.exercises.length;
	let isPicking = $state(false);
	let hasPressedSave = $state(false);
	let isSending = $state(false);
	let isSaved = false;
	let refusal = $state<string | null>(null);
	let removed = $state('');
	let exercisesHeading = $state<HTMLHeadingElement>();

	const nameOfExercise = (exerciseId: string) =>
		exercises.find(({ id }) => id === exerciseId)?.name ?? 'Unknown exercise';

	/** Numbers an exercise that's in the workout more than once. */
	function nameInList({ exerciseId }: DraftExercise, index: number): string {
		const name = nameOfExercise(exerciseId);
		const isRepeated =
			draft.exercises.filter((other) => other.exerciseId === exerciseId).length > 1;
		return isRepeated ? `${name} (number ${index + 1})` : name;
	}

	let problems = $derived(hasPressedSave ? findDraftProblems(draft, nameOfExercise) : []);

	askBeforeLeaving(() => isDirty && !isSaved);

	function move(from: number, to: number) {
		const [exercise] = draft.exercises.splice(from, 1);
		draft.exercises.splice(to, 0, exercise);
	}

	function add(exerciseId: string) {
		draft.exercises.push(newDraftExercise(opened, exerciseId, nextId++));
		isPicking = false;
	}

	function remove(index: number) {
		removed = `Removed ${nameInList(draft.exercises[index], index)}`;
		draft.exercises.splice(index, 1);
		// The button that was pressed has gone.
		exercisesHeading?.focus();
	}

	async function save() {
		hasPressedSave = true;
		refusal = null;
		if (findDraftProblems(draft, nameOfExercise).length > 0) return;
		if (!isDirty) return onsaved(null);

		isSending = true;
		const setup = buildSetup(opened, key, $state.snapshot(draft), usedWorkoutKeys);
		const result = await send<{ undoRevision: number }>('save', {
			setup: JSON.stringify(setup),
			openedRevision: String(revision)
		});
		isSending = false;
		if ('problem' in result) {
			refusal = result.problem;
			return;
		}
		isSaved = true;
		onsaved({ name: draft.name.trim(), undoRevision: result.reply.undoRevision });
	}
</script>

<PageHeader title={key === null ? 'New workout' : 'Edit workout'}>
	{#snippet back()}
		<Button variant="round" href="/workouts" label="Back to Workouts">
			<Icon name="left" />
		</Button>
	{/snippet}
</PageHeader>

{#if isMissing}
	<p>That workout isn't in your setup any more.</p>
{:else}
	<!-- Anything changed while it's sending wouldn't be saved. -->
	<div class="fields" inert={isSending}>
		<TextField variant="form" label="Name" autocomplete="off" bind:value={draft.name} />
		<p class="quiet">
			An AI app you connect can change the rules for adding weight, warm-ups, messages and the
			workout screen's layout.
		</p>

		<h2 bind:this={exercisesHeading} tabindex="-1">Exercises</h2>
		{#if draft.exercises.length === 0}
			<p class="quiet">None yet. A workout needs at least one.</p>
		{/if}
		<ReorderList items={draft.exercises} nameOf={nameInList} onmove={move}>
			{#snippet row(exercise, index)}
				{const name = $derived(nameInList(exercise, index))}
				<h3>{nameOfExercise(exercise.exerciseId)}</h3>
				<div class="field" role="group" aria-label="Sets of {name}">
					<span aria-hidden="true">Sets</span>
					<Stepper whole label="Sets of {name}" bind:value={exercise.sets} />
				</div>
				<div class="field" role="group" aria-label="Fewest reps of {name}">
					<span aria-hidden="true">Fewest reps</span>
					<Stepper whole label="Fewest reps of {name}" bind:value={exercise.minReps} />
				</div>
				<div class="field" role="group" aria-label="Most reps of {name}">
					<span aria-hidden="true">Most reps</span>
					<Stepper whole label="Most reps of {name}" bind:value={exercise.maxReps} />
				</div>
				<label class="failure">
					<input
						type="checkbox"
						aria-label="Go to failure: {name}"
						bind:checked={exercise.toFailure}
					/>
					Go to failure
				</label>
			{/snippet}
			{#snippet actions(exercise, index)}
				<Button
					variant="round"
					label="Remove {nameInList(exercise, index)}"
					onclick={() => remove(index)}
				>
					<Icon name="bin" />
				</Button>
			{/snippet}
		</ReorderList>
		<p class="visually-hidden" role="status">{removed}</p>
		<Button variant="soft" size="large" onclick={() => (isPicking = true)}>Add exercise</Button>
	</div>

	<SaveBar
		hasWaitingProposal={editing.hasWaitingProposal}
		{hasWorkoutInProgress}
		{problems}
		{refusal}
		{isSending}
		onsave={save}
	/>

	<Panel bind:open={isPicking} title="Add exercise">
		<ExercisePicker {exercises} onpick={({ id }) => add(id)} />
	</Panel>
{/if}

<style>
	.fields {
		display: flex;
		flex-direction: column;
		gap: var(--gap-sections);
	}

	p {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.quiet {
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	h3 {
		margin: 0 0 var(--space-2);
		font-size: var(--text-body);
		overflow-wrap: anywhere;
	}

	.field {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		margin-bottom: var(--space-2);
		font-weight: 500;
	}

	.field > :global(.stepper) {
		width: 13rem;
	}

	.failure {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--tap);
		cursor: pointer;
	}

	.failure input {
		width: 1.5rem;
		height: 1.5rem;
		margin: 0;
		accent-color: var(--color-main);
	}
</style>
