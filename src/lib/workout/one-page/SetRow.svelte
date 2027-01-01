<!-- One set: its type, last result, weight, reps and tick. -->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import { FOCUS, type OnePageWorkout, type SetRow } from '../one-page.svelte.ts';

	let { workout, row }: { workout: OnePageWorkout; row: SetRow } = $props();

	const uid = $props.id();
	let describedBy = $derived(row.problem ? `${uid}-problem` : undefined);
</script>

<li class={{ done: row.isDone }}>
	<div class="row">
		<Button
			variant="outlined"
			class="badge"
			aria-label="Set type of {row.name}: {row.typeName}"
			data-focus={FOCUS.badge(row.id)}
			onclick={() => workout.showPanel({ kind: 'set', setId: row.id })}
		>
			{row.badge}
		</Button>
		{#if row.lastResult}
			<!-- `aria-disabled`, because `disabled` would drop the focus of someone using a keyboard. -->
			<button
				type="button"
				class="last"
				aria-label="Use last result {row.lastResult} for {row.name}"
				aria-disabled={row.isDone}
				onclick={() => workout.useLastResult(row.id)}
			>
				{row.lastResult}
			</button>
		{:else}
			<span class="none">
				<span aria-hidden="true">–</span>
				<span class="visually-hidden">No last result for {row.name}</span>
			</span>
		{/if}
		<input
			inputmode="decimal"
			autocomplete="off"
			aria-label="Weight in {workout.unit} for {row.name}"
			aria-invalid={row.isWeightInvalid ? 'true' : undefined}
			aria-describedby={describedBy}
			data-focus={FOCUS.weight(row.id)}
			readonly={row.isDone}
			bind:value={() => row.weight, (text) => workout.typeWeight(row.id, text)}
		/>
		<input
			inputmode="numeric"
			autocomplete="off"
			aria-label="Reps for {row.name}"
			aria-invalid={row.isRepsInvalid ? 'true' : undefined}
			aria-describedby={describedBy}
			readonly={row.isDone}
			bind:value={() => row.reps, (text) => workout.typeReps(row.id, text)}
		/>
		<button
			type="button"
			class="tick"
			aria-label="{row.name} done"
			aria-pressed={row.isDone}
			onclick={() => workout.toggleDone(row.id)}
		>
			{#if row.isDone}<Icon name="check" size={22} />{/if}
		</button>
	</div>
	{#if row.rest}
		<p class="detail">Rest {row.rest}</p>
	{/if}
	{#if row.otherEquipment}
		<p class="detail">On {row.otherEquipment}</p>
	{/if}
	<!-- Always here, because screen readers only announce changes to an alert they know about. -->
	<div id="{uid}-problem" class="problem" role="alert">
		{#if row.problem}<Icon name="warning" size={18} />{row.problem}{/if}
	</div>
</li>

<style>
	li {
		border-radius: var(--radius-input-small);
	}

	.done {
		background: var(--color-tint);
	}

	.row {
		display: grid;
		grid-template-columns: var(--set-columns);
		align-items: center;
		gap: var(--space-1-5);
		min-height: var(--height-button);
	}

	.row :global(.badge) {
		padding: 0;
	}

	.last,
	.tick,
	input {
		min-width: 0;
		min-height: var(--tap);
		border-radius: var(--radius-input-small);
		color: var(--color-text);
	}

	.last {
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--color-quiet);
		font-size: var(--text-second);
		text-decoration: underline dotted;
	}

	.last[aria-disabled='true'] {
		cursor: default;
		text-decoration: none;
	}

	.none {
		color: var(--color-quiet);
		text-align: center;
	}

	input {
		width: 100%;
		padding: 0 var(--space-1);
		border: 1.5px solid var(--color-field);
		background: var(--color-card);
		font-size: var(--text-section);
		font-weight: 600;
		text-align: center;
	}

	input[readonly] {
		border-color: transparent;
		background: transparent;
	}

	input[aria-invalid] {
		border: 2px solid var(--color-danger);
	}

	/* An empty box until the set is done, then a filled one with a check. */
	.tick {
		display: grid;
		place-items: center;
		width: var(--tap);
		padding: 0;
		border: 2px solid var(--color-field);
		background: var(--color-card);
	}

	.tick[aria-pressed='true'] {
		border-color: var(--color-main);
		background: var(--color-main);
		color: var(--color-card);
	}

	.detail {
		margin: 0;
		padding: 0 var(--space-2) var(--space-1);
		color: var(--color-quiet);
		font-size: var(--text-second);
		overflow-wrap: anywhere;
	}

	.problem {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		color: var(--color-danger);
		font-size: var(--text-label);
		font-weight: 600;
	}

	.problem:not(:empty) {
		padding: var(--space-1) 0;
	}

	.problem:empty {
		position: absolute;
	}
</style>
