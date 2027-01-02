<!-- Edits one workout, or makes a new one. Nothing changes until Save. -->
<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type { Exercise } from '#lib/exercises/index.ts';
	import { describeSuperset } from '#lib/setup/describe-exercise.ts';
	import {
		canMoveOnePlace,
		groupWithNext,
		moveOnePlace,
		takeOutOfSuperset,
		tidyList,
		type Step
	} from '#lib/setup/edit/index.ts';
	import type { SetupToEdit } from '#lib/server/setups/index.ts';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ExercisePicker, { type PickableExercise } from '#lib/ui/ExercisePicker.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import Stepper from '#lib/ui/Stepper.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import { findSupersetPlace, labelSuperset } from '#lib/workout/workouts.ts';
	import {
		buildSetup,
		findDraftProblems,
		newDraftExercise,
		openDraft,
		type DraftExercise
	} from './draft.ts';
	import ExerciseExtras from './ExerciseExtras.svelte';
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
	const restTimer = opened.screens.workout
		.filter((part) => part.component === 'timer')
		.find(({ kind }) => (kind ?? 'rest') === 'rest');
	/** In seconds. Null if the setup has no rest timer. */
	const restTimerLength = restTimer ? (restTimer.seconds ?? 120) : null;

	const draft = $state(openDraft(opened, isMissing ? null : key));
	const openedJson = JSON.stringify(draft);
	let isDirty = $derived(JSON.stringify(draft) !== openedJson);

	let nextId = draft.exercises.length;
	let isPicking = $state(false);
	let hasPressedSave = $state(false);
	let isSending = $state(false);
	let isSaved = false;
	let refusal = $state<string | null>(null);
	/** What screen readers are told about a change other than a move. */
	let announcement = $state('');
	let fields = $state<HTMLDivElement>();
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

	const supersetOf = (index: number) =>
		findSupersetPlace(draft.exercises, index, (other) => nameInList(draft.exercises[other], other));

	/** Such as "2 of 5". */
	const describePlace = (index: number) => `${index + 1} of ${draft.exercises.length}`;

	const findIndex = (id: number) => draft.exercises.findIndex((exercise) => exercise.id === id);

	function move(from: number, to: number): string {
		const { id, superset } = draft.exercises[from];
		moveOnePlace(draft.exercises, from, (to - from) as Step);
		const index = findIndex(id);
		const exercise = draft.exercises[index];
		const name = nameInList(exercise, index);
		if (superset !== undefined && exercise.superset === undefined) {
			return `${name} is out of its superset, at ${describePlace(index)}`;
		}
		const within = exercise.superset === undefined ? '' : ' in its superset';
		return `${name} moved to ${describePlace(index)}${within}`;
	}

	/** Groups or takes out, then says what happened and puts the focus back on the exercise. */
	async function regroup(id: number, change: typeof groupWithNext) {
		change(draft.exercises, findIndex(id));
		const index = findIndex(id);
		const name = nameInList(draft.exercises[index], index);
		const superset = supersetOf(index);
		const where = superset ? describeSuperset(superset.partnerNames) : 'out of its superset';
		// Emptied first, so that the same words are announced again.
		announcement = '';
		await tick();
		announcement = `${name} is ${where}, at ${describePlace(index)}`;

		// The button that was pressed has gone, or its exercise has moved.
		const control =
			fields?.querySelector<HTMLElement>(`[data-superset-control="${id}"]`) ??
			fields?.querySelector<HTMLElement>(`[data-extras="${id}"]`);
		control?.focus();
	}

	function add(exerciseId: string) {
		draft.exercises.push(newDraftExercise(opened, exerciseId, nextId++));
		isPicking = false;
	}

	function remove(index: number) {
		announcement = `Removed ${nameInList(draft.exercises[index], index)}`;
		draft.exercises.splice(index, 1);
		tidyList(draft.exercises);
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
	<Card>
		<p>That workout isn't in your setup any more.</p>
	</Card>
{:else}
	<div class="sections">
		<!-- Anything changed while it's sending wouldn't be saved. -->
		<div class="sections" inert={isSending} bind:this={fields}>
			<Card>
				<TextField variant="form" label="Name" autocomplete="off" bind:value={draft.name} />
				<p class="quiet type-secondary">
					An AI app you connect can change the rules for adding weight, warm-ups, messages and the
					workout screen's layout.
				</p>
			</Card>

			<Card as="section">
				<div class="exercises">
					<h2 class="type-section-heading" bind:this={exercisesHeading} tabindex="-1">Exercises</h2>
					{#if draft.exercises.length === 0}
						<p class="quiet type-secondary">None yet. A workout needs at least one.</p>
					{/if}
					<ReorderList
						items={draft.exercises}
						nameOf={nameInList}
						onmove={move}
						canMove={(from, to) => canMoveOnePlace(draft.exercises, from, (to - from) as Step)}
						groupOf={supersetOf}
					>
						{#snippet row(exercise, index)}
							{const name = $derived(nameInList(exercise, index))}
							{const superset = $derived(supersetOf(index))}
							<h3 class="type-section-heading">{nameOfExercise(exercise.exerciseId)}</h3>
							{#if superset}
								<p class="superset type-secondary">{labelSuperset(superset)}</p>
							{/if}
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
							<ExerciseExtras
								{exercise}
								{name}
								{restTimerLength}
								canGroup={index < draft.exercises.length - 1 && (!superset || superset.isLast)}
								ongroup={() => regroup(exercise.id, groupWithNext)}
								ontakeout={() => regroup(exercise.id, takeOutOfSuperset)}
							/>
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
					<p class="visually-hidden" role="status">{announcement}</p>
					<Button variant="soft" size="large" onclick={() => (isPicking = true)}>
						Add exercise
					</Button>
				</div>
			</Card>
		</div>

		<SaveBar
			hasWaitingProposal={editing.hasWaitingProposal}
			{hasWorkoutInProgress}
			{problems}
			{refusal}
			{isSending}
			onsave={save}
		/>
	</div>

	<Panel bind:open={isPicking} title="Add exercise">
		<ExercisePicker {exercises} onpick={({ id }) => add(id)} />
	</Panel>
{/if}

<style>
	.sections,
	.exercises {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	.exercises {
		gap: var(--space-3);
	}

	p {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.quiet {
		margin-top: var(--space-2);
		color: var(--color-quiet);
	}

	.exercises .quiet {
		margin-top: 0;
	}

	h3 {
		margin: 0 0 var(--space-2);
		overflow-wrap: anywhere;
	}

	.superset {
		margin-bottom: var(--space-2);
		color: var(--color-main);
		font-weight: 700;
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

	.field :global(.stepper label) {
		container-type: inline-size;
	}

	/*
	 * The guide's "Stepper number", which the shared stepper can't be given as a class. It shrinks so
	 * that a long number isn't cut off. A digit is about 0.72 of the font size wide, and the shared
	 * stepper keeps `size` at the number of characters.
	 */
	.field :global(.stepper input) {
		--characters: 2;
		font-family: var(--font-title);
		/* The room taken off is for the focus ring, which the buttons would cover. */
		font-size: min(2.5rem, calc((100cqi - 0.75rem) / (var(--characters) * 0.72)));
		font-stretch: 116%;
		font-weight: 800;
		letter-spacing: -0.02em;
		text-align: center;
	}

	.field :global(.stepper input[size='3']) {
		--characters: 3;
	}

	.field :global(.stepper input:not([size='1'], [size='2'], [size='3'])) {
		--characters: 5;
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
