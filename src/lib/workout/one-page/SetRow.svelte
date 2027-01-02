<!-- One set: its type, last result, weight, reps and tick. -->
<script lang="ts">
	import Icon from '#lib/ui/Icon.svelte';
	import { FOCUS, type OnePageWorkout, type SetRow } from '../one-page.svelte.ts';

	let { workout, row }: { workout: OnePageWorkout; row: SetRow } = $props();

	const uid = $props.id();
	let describedBy = $derived(row.problem ? `${uid}-problem` : undefined);

	/**
	 * For a weight or reps field or button. When a change of layout hides it while it has the focus,
	 * this moves the focus to the one shown in its place, which has the same `data-focus`.
	 */
	function handOverFocus(control: HTMLElement) {
		function focusTheOneShown() {
			if (control.checkVisibility()) return;
			const selector = `[data-focus="${control.dataset.focus}"]`;
			const marked = control.parentElement!.querySelectorAll<HTMLElement>(selector);
			[...marked].find((element) => element.checkVisibility())?.focus();
		}
		// A change of size is usually reported while what's hidden still has the focus.
		const observer = new ResizeObserver(() => {
			if (document.activeElement === control) focusTheOneShown();
		});
		observer.observe(control);
		// But when the browser applies new styles between two frames, as it can part way through a fold,
		// it may take the focus first. The focus goes nowhere then, so there's no `relatedTarget`.
		function onBlur(event: FocusEvent) {
			if (!event.relatedTarget) focusTheOneShown();
		}
		control.addEventListener('blur', onBlur);
		return () => {
			observer.disconnect();
			control.removeEventListener('blur', onBlur);
		};
	}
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
		<!--
			Weight and reps are each a field and a button, and the layout shows one of the two. A phone
			and the closed folding phone have the button, which opens the panel.
		-->
		<input
			{@attach handOverFocus}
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
		<button
			{@attach handOverFocus}
			type="button"
			class={['opens-panel type-table-number', { invalid: row.isWeightInvalid }]}
			aria-label="Weight in {workout.unit} for {row.name}: {row.weight || 'none'}"
			aria-haspopup="dialog"
			aria-disabled={row.isDone}
			aria-describedby={describedBy}
			data-focus={FOCUS.weight(row.id)}
			onclick={() => workout.showNumbers(row.id, 'weight')}
		>
			{row.weight || '–'}
		</button>
		<input
			{@attach handOverFocus}
			class="type-table-number"
			inputmode="numeric"
			autocomplete="off"
			aria-label="Reps for {row.name}"
			aria-invalid={row.isRepsInvalid ? 'true' : undefined}
			aria-describedby={describedBy}
			readonly={row.isDone}
			data-focus={FOCUS.reps(row.id)}
			bind:value={() => row.reps, (text) => workout.typeReps(row.id, text)}
		/>
		<button
			{@attach handOverFocus}
			type="button"
			class={['opens-panel type-table-number', { invalid: row.isRepsInvalid }]}
			aria-label="Reps for {row.name}: {row.reps || 'none'}"
			aria-haspopup="dialog"
			aria-disabled={row.isDone}
			aria-describedby={describedBy}
			data-focus={FOCUS.reps(row.id)}
			onclick={() => workout.showNumbers(row.id, 'reps')}
		>
			{row.reps || '–'}
		</button>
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
	.opens-panel,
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

	input,
	.opens-panel {
		width: 100%;
		border: 2px solid transparent;
		border-radius: var(--radius-input-small);
		background: var(--color-track);
		text-align: center;
	}

	.current :is(input, .opens-panel) {
		border-color: var(--color-main);
	}

	input[readonly],
	.opens-panel[aria-disabled='true'] {
		border-color: transparent;
		background: transparent;
	}

	.opens-panel[aria-disabled='true'] {
		cursor: default;
	}

	li :is(input[aria-invalid], .opens-panel.invalid) {
		border-color: var(--color-danger);
	}

	/* The desktop, split and upright layouts type into the field. */
	.opens-panel {
		display: none;
	}

	/* The closed folding phone, and either half of Split View. */
	:global(:root[data-layout='column']) input {
		display: none;
	}

	:global(:root[data-layout='column']) .opens-panel {
		display: block;
	}

	/* A phone. */
	@media (max-width: 767.98px) {
		:global(:root:not([data-layout])) input {
			display: none;
		}

		:global(:root:not([data-layout])) .opens-panel {
			display: block;
		}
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
