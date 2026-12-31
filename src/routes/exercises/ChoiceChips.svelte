<!-- A named group of chips. Radios pick one of them, and checkboxes any number. -->
<script lang="ts">
	import { toLabel } from '#lib/ui/ExercisePicker.svelte';

	interface Props {
		legend: string;
		/** The field's name in the form. */
		name: string;
		type: 'radio' | 'checkbox';
		options: readonly string[];
		chosen?: string[];
		/** Options that can't be chosen. */
		unavailable?: readonly string[];
		/** What's wrong with the choice. */
		error?: string;
	}

	let {
		legend,
		name,
		type,
		options,
		chosen = $bindable([]),
		unavailable = [],
		error
	}: Props = $props();

	const uid = $props.id();

	function choose(option: string, isChecked: boolean) {
		if (type === 'radio') {
			chosen = [option];
		} else if (isChecked) {
			chosen = [...chosen, option];
		} else {
			chosen = chosen.filter((other) => other !== option);
		}
	}
</script>

<fieldset aria-describedby={error ? `${uid}-error` : undefined}>
	<legend>{legend}</legend>
	<div class="chips">
		{#each options as option (option)}
			<label>
				<input
					{type}
					{name}
					value={option}
					required={type === 'radio'}
					checked={chosen.includes(option)}
					disabled={unavailable.includes(option)}
					onchange={(event) => choose(option, event.currentTarget.checked)}
				/>
				<span>{toLabel(option)}</span>
			</label>
		{/each}
	</div>
	{#if error}
		<p id="{uid}-error" role="alert">{error}</p>
	{/if}
</fieldset>

<style>
	fieldset {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend {
		margin-bottom: var(--space-1-5);
		padding: 0;
		font-size: var(--text-label);
		font-weight: 600;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	label {
		position: relative;
		display: grid;
		place-items: center;
		min-width: var(--tap);
		min-height: var(--tap);
		padding: 0 var(--space-3-5);
		border: 1.5px solid var(--color-field);
		border-radius: var(--radius-round);
		font-size: var(--text-label);
		cursor: pointer;
	}

	/* The input covers its chip, unseen, so the whole chip can be pressed. */
	input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}

	label:has(input:checked) {
		border-color: var(--color-main);
		background: var(--color-tint);
		color: var(--color-main);
		font-weight: 700;
	}

	label:has(input:disabled) {
		border-color: transparent;
		background: var(--color-track);
		color: var(--color-quiet);
	}

	label:has(input:focus-visible) {
		outline: 3px solid var(--color-main);
		outline-offset: 2px;
	}

	p {
		margin: var(--space-1-5) 0 0;
		color: var(--color-danger);
		font-size: var(--text-label);
		font-weight: 600;
	}
</style>
