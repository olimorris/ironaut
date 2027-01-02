<!-- One exercise on the one-page screen, with a row for each of its sets. -->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import LoadPicture from '../load-picture/LoadPicture.svelte';
	import { FOCUS, type ExerciseBlock, type OnePageWorkout } from '../one-page.svelte.ts';
	import SetRow from './SetRow.svelte';

	let { workout, exercise }: { workout: OnePageWorkout; exercise: ExerciseBlock } = $props();

	const uid = $props.id();

	function giveStartingWeight(event: SubmitEvent) {
		event.preventDefault();
		workout.giveStartingWeight(exercise.key);
	}
</script>

<Card as="section" class="exercise" aria-labelledby="{uid}-name">
	<div class="heading">
		<div class="title">
			{#if exercise.supersetLabel}
				<p class="superset-label">{exercise.supersetLabel}</p>
			{/if}
			<h2
				id="{uid}-name"
				class={exercise.hasCurrentSet ? 'type-current-exercise' : 'type-section-heading'}
			>
				{exercise.name}
			</h2>
		</div>
		<Button
			variant="round"
			label="Options for {exercise.name}"
			data-focus={FOCUS.options(exercise.key)}
			onclick={() => workout.showPanel({ kind: 'exercise', key: exercise.key })}
		>
			<Icon name="more" />
		</Button>
	</div>
	<p class="reason">{exercise.targetReason}</p>
	{#if exercise.load}
		<div class="load">
			<LoadPicture {...exercise.load} unit={workout.unit} size="small" />
		</div>
	{/if}
	{#if exercise.note}
		<p class="note"><Icon name="pin" size={18} /><span>{exercise.note}</span></p>
	{/if}
	{#if exercise.flagMessage}
		<WarningBox title={exercise.flagMessage} />
	{/if}
	<button
		type="button"
		class="text-button"
		aria-label="Equipment for {exercise.name}: {exercise.equipmentName}"
		onclick={() => workout.showPanel({ kind: 'equipment', key: exercise.key })}
	>
		Equipment: {exercise.equipmentName}
	</button>
	{#if exercise.startingWeight}
		<form onsubmit={giveStartingWeight}>
			<TextField
				variant="form"
				label="Starting weight for {exercise.name} ({workout.unit})"
				hint="There's no history for this exercise on this equipment. Pick a weight you can lift for {exercise
					.startingWeight.reps} reps, or 0 for bodyweight alone."
				inputmode="decimal"
				autocomplete="off"
				error={exercise.startingWeight.problem ?? undefined}
				bind:value={
					() => exercise.startingWeight?.text ?? '',
					(text) => workout.typeStartingWeight(exercise.key, text)
				}
			/>
			<Button variant="soft" size="large" type="submit">Use this weight</Button>
		</form>
	{/if}
	<div class="table">
		<div class="columns" aria-hidden="true">
			<span>Set</span>
			<span>Last</span>
			<span>{workout.unit}</span>
			<span>Reps</span>
			<span>Done</span>
		</div>
		<ul>
			{#each exercise.rows as row (row.id)}
				<SetRow {workout} {row} />
			{/each}
		</ul>
	</div>
	<button
		type="button"
		class="text-button"
		aria-label="Add set to {exercise.name}"
		data-focus={FOCUS.addSet(exercise.key)}
		onclick={() => workout.addSet(exercise.key)}
	>
		Add set
	</button>
</Card>

<style>
	:global(.exercise) {
		--set-columns: 2.25rem minmax(0, 1fr) 4.875rem 4.125rem 3rem;

		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.heading {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
	}

	.title {
		display: flex;
		flex: 1;
		flex-direction: column;
		justify-content: center;
		min-width: 0;
		min-height: var(--tap);
	}

	h2 {
		overflow-wrap: anywhere;
	}

	p {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.superset-label {
		color: var(--color-main);
		font-size: var(--text-second);
		font-weight: 700;
	}

	.reason {
		color: var(--color-quiet);
	}

	/* The caption goes beside the bar, or under it when there are too many plates for both. */
	.load :global(.load-picture) {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		column-gap: var(--space-3);
	}

	/* The bar runs off the section's edge, over its own padding. */
	.load :global(.barbell) {
		margin-left: calc(-1 * var(--space-5));
	}

	.load :global(p) {
		flex: 1 1 8rem;
		min-width: 0;
		margin: 0;
		overflow-wrap: anywhere;
	}

	.note {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-input-small);
		background: var(--color-note);
		color: var(--color-onnote);
		font-weight: 600;
	}

	/* A note keeps the line breaks it was written with. */
	.note span {
		min-width: 0;
		white-space: pre-line;
	}

	.text-button {
		align-self: flex-start;
		min-width: var(--tap);
		min-height: var(--tap);
		max-width: 100%;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--color-main);
		font-weight: 700;
		text-align: left;
		overflow-wrap: anywhere;
	}

	form {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	/* Edge to edge, over the section's own padding. */
	.table {
		margin: 0 calc(-1 * var(--space-5));
	}

	/* The same columns as a row. */
	.columns {
		display: grid;
		grid-template-columns: var(--set-columns);
		gap: var(--space-1-5);
		padding: 0 var(--space-5) var(--space-1);
		color: var(--color-quiet);
		font-size: var(--text-tiny);
		font-weight: 700;
		text-align: center;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
