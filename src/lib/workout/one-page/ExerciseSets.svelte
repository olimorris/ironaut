<!-- One exercise on the one-page screen, with a row for each of its sets. -->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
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
		<h2 id="{uid}-name">{exercise.name}</h2>
		<Button
			variant="outlined"
			aria-label="Options for {exercise.name}"
			data-focus={FOCUS.options(exercise.key)}
			onclick={() => workout.showPanel({ kind: 'exercise', key: exercise.key })}
		>
			Options
		</Button>
	</div>
	<p class="target">{exercise.target}</p>
	{#if exercise.flagMessage}
		<WarningBox title={exercise.flagMessage} />
	{/if}
	<Button
		variant="soft"
		aria-label="Equipment for {exercise.name}: {exercise.equipmentName}"
		onclick={() => workout.showPanel({ kind: 'equipment', key: exercise.key })}
	>
		<span class="equipment">Equipment: {exercise.equipmentName}</span>
	</Button>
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
	{#if exercise.note}
		<p class="note">{exercise.note}</p>
	{/if}
	<div class="columns" aria-hidden="true">
		<span>Set</span>
		<span>Last time</span>
		<span>{workout.unit}</span>
		<span>Reps</span>
		<span>Done</span>
	</div>
	<ul>
		{#each exercise.rows as row (row.id)}
			<SetRow {workout} {row} />
		{/each}
	</ul>
	<Button
		variant="outlined"
		aria-label="Add set to {exercise.name}"
		data-focus={FOCUS.addSet(exercise.key)}
		onclick={() => workout.addSet(exercise.key)}
	>
		Add set
	</Button>
</Card>

<style>
	:global(.exercise) {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.heading {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
	}

	h2 {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	p {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.target {
		font-weight: 700;
	}

	/* A note keeps the line breaks it was written with. */
	.note {
		color: var(--color-quiet);
		white-space: pre-line;
	}

	.equipment {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	form {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	/* The same columns as a row. */
	.columns {
		display: grid;
		grid-template-columns: var(--set-columns);
		gap: var(--space-1-5);
		color: var(--color-quiet);
		font-size: var(--text-tiny);
		font-weight: 700;
		text-align: center;
	}

	:global(.exercise) {
		--set-columns: var(--tap) minmax(0, 1fr) 4rem 3rem var(--tap);
	}

	ul {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
