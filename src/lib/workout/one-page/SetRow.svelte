<!-- One set: its type, last result, weight, reps and tick. -->
<script lang="ts">
	import Icon from '#lib/ui/Icon.svelte';
	import { FOCUS, type OnePageWorkout, type SetRow } from '../one-page.svelte.ts';

	let { workout, row }: { workout: OnePageWorkout; row: SetRow } = $props();

	const uid = $props.id();
	let describedBy = $derived(row.problem ? `${uid}-problem` : undefined);
</script>

<li
	class={{ done: row.isDone, current: row.isCurrent }}
	aria-current={row.isCurrent ? 'step' : undefined}
>
	<div class="row">
		<button
			type="button"
			class="badge"
			aria-label="Set type of {row.name}: {row.typeName}"
			data-focus={FOCUS.badge(row.id)}
			onclick={() => workout.showPanel({ kind: 'set', setId: row.id })}
		>
			{row.badge}
		</button>
		{#if row.lastResult}
			<!-- `aria-disabled`, because `disabled` would drop the focus of someone using a keyboard. -->
			<button
				type="button"
				class="last"
				aria-label="Use last result {row.lastResult} for {row.name}"
				aria-disabled={row.isDone}
				onclick={() => workout.useLastResult(row.id)}
			>
				{row.lastResultWithoutUnit}
			</button>
		{:else}
			<span class="none">
				<span aria-hidden="true">–</span>
				<span class="visually-hidden">No last result for {row.name}</span>
			</span>
		{/if}
		<input
			class="type-table-number"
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
			class="type-table-number"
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
			<Icon name="check" size={22} />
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
		padding: 0 var(--space-5);
	}

	li:not(:first-child) {
		border-top: 1px solid var(--color-line);
	}

	.done {
		background: var(--color-done);
	}

	.row {
		display: grid;
		grid-template-columns: var(--set-columns);
		align-items: center;
		gap: var(--space-1-5);
		min-height: var(--height-button);
	}

	.badge,
	.last,
	.tick,
	input {
		min-width: 0;
		min-height: var(--tap);
		padding: 0;
		color: var(--color-text);
	}

	/* Wider than its column, so that it's still easy to tap. */
	.badge {
		justify-self: center;
		width: var(--tap);
		border: 0;
		background: transparent;
		font-weight: 700;
	}

	.last {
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
		border: 2px solid transparent;
		border-radius: var(--radius-input-small);
		background: var(--color-track);
		text-align: center;
	}

	.current input {
		border-color: var(--color-main);
	}

	input[readonly] {
		border-color: transparent;
		background: transparent;
	}

	li input[aria-invalid] {
		border-color: var(--color-danger);
	}

	/* An outlined check until the set is done, then a solid one. */
	.tick {
		display: grid;
		place-items: center;
		border: 1.5px solid var(--color-field);
		border-radius: var(--radius-tile);
		background: transparent;
		color: var(--color-quiet);
	}

	.tick[aria-pressed='true'] {
		border-color: var(--color-ondone);
		background: var(--color-ondone);
		color: var(--color-done);
	}

	.detail {
		margin: 0;
		padding: 0 0 var(--space-1);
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
