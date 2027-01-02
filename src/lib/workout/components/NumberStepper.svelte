<!-- A number to change with big minus and plus buttons, or by typing. The caller keeps the number. -->
<script lang="ts">
	import { tick } from 'svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import { editable, parseNumber } from '#lib/ui/number.ts';

	interface Props {
		label: string;
		/** Null when there's none, or what's typed can't be used. */
		value: number | null;
		/** Shown after the number. */
		unit?: string;
		/** Said after the number when a press changes it, such as "reps". */
		spokenUnit: string;
		/** Where the minus and plus buttons go. Null when they can't go further. */
		nextDown: number | null;
		nextUp: number | null;
		/** Names the buttons for screen readers, such as "Fewer reps". */
		downLabel: string;
		upLabel: string;
		/** Whether 2.5 can be typed as well as 2. */
		allowDecimals?: boolean;
		onChange: (value: number | null) => void;
	}

	let {
		label,
		value,
		unit,
		spokenUnit,
		nextDown,
		nextUp,
		downLabel,
		upLabel,
		allowDecimals = false,
		onChange
	}: Props = $props();

	const uid = $props.id();

	/** Without the thousands separator, to match the target text (docs/adr/0018). */
	const shown = (number: number | null) => editable(number).replaceAll(',', '');

	function read(text: string): number | null {
		const number = parseNumber(text);
		const canUse =
			number !== null && (allowDecimals ? Number.isFinite(number) : Number.isInteger(number));
		return canUse ? number : null;
	}

	let field = $state<HTMLInputElement>();
	let typed = $state<string>();
	/** Kept as it was typed, such as "80.", until something else changes the number. */
	let text = $derived(typed !== undefined && read(typed) === value ? typed : shown(value));
	/** What a press came to, because screen readers only say the button's name. */
	let announcement = $state('');

	async function press(next: number | null) {
		if (next === null) return;
		typed = undefined;
		onChange(next);
		// The caller has the last word on the value, so wait to hear it.
		await tick();
		announcement = value === null ? '' : `${shown(value)} ${spokenUnit}`;
	}

	async function type(input: HTMLInputElement) {
		typed = input.value;
		announcement = '';
		onChange(read(typed));
		// If the caller kept its old value, `text` hasn't changed and Svelte leaves the field alone.
		await tick();
		if (input.value !== text) input.value = text;
	}
</script>

<div class="number">
	<label for={uid}>
		{label}{#if unit}<span class="visually-hidden">, {unit}</span>{/if}
	</label>
	<div class="controls">
		<!-- `aria-disabled`, because `disabled` would drop the focus of someone using a keyboard. -->
		<button
			type="button"
			aria-label={downLabel}
			aria-disabled={nextDown === null}
			onclick={() => press(nextDown)}
		>
			<Icon name="minus" />
		</button>
		<!-- All of the middle can be tapped to type. The label above already names the field. -->
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<div class="middle" style:--characters={text.length} onclick={() => field?.focus()}>
			<input
				bind:this={field}
				id={uid}
				type="text"
				inputmode={allowDecimals ? 'decimal' : 'numeric'}
				autocomplete="off"
				size={Math.max(text.length, 2)}
				aria-invalid={value === null && text !== '' ? 'true' : undefined}
				value={text}
				onfocus={(event) => event.currentTarget.select()}
				oninput={(event) => type(event.currentTarget)}
			/>
			{#if unit}<span class="unit" aria-hidden="true">{unit}</span>{/if}
		</div>
		<button
			type="button"
			aria-label={upLabel}
			aria-disabled={nextUp === null}
			onclick={() => press(nextUp)}
		>
			<Icon name="plus" />
		</button>
	</div>
	<span class="visually-hidden" role="status">{announcement}</span>
</div>

<style>
	.number {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--space-1-5);
		min-width: 0;
	}

	label {
		color: var(--part-quiet);
		font-size: var(--text-label);
		font-weight: 600;
		text-align: center;
	}

	.controls {
		display: flex;
		gap: var(--space-1);
		padding: var(--space-1);
		border-radius: var(--radius-stepper);
		background: var(--part-strip);
	}

	button {
		display: grid;
		flex: none;
		place-items: center;
		width: max(var(--part-control), 3.5rem);
		height: var(--part-control);
		padding: 0;
		border: 0;
		border-radius: var(--radius-tile);
		background: var(--part-button);
		color: var(--part-icon);
		/* Quick presses in a row don't zoom the page. */
		touch-action: manipulation;
	}

	button[aria-disabled='true'] {
		background: transparent;
		opacity: 0.4;
		cursor: default;
	}

	.middle {
		container-type: inline-size;
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 5px;
		min-width: 0;
		padding: 0 var(--space-1);
		border-radius: var(--radius-tile);
		cursor: text;
	}

	.middle:focus-within {
		outline: 3px solid var(--color-main);
		outline-offset: -3px;
	}

	/* The box around it shows the focus. */
	input {
		flex: 0 1 auto;
		min-width: 2ch;
		max-width: 100%;
		height: 100%;
		min-height: var(--tap);
		field-sizing: content;
		padding: 0;
		border: 0;
		outline: 0;
		background: transparent;
		color: var(--part-text);
		font-family: var(--font-title);
		/* Shrinks to fit a long number beside its unit. A digit is about 0.72 of the font size wide. */
		font-size: min(var(--part-number), calc((100cqi - 2rem) / (max(var(--characters), 1) * 0.72)));
		font-stretch: 116%;
		font-variant-numeric: tabular-nums;
		font-weight: 800;
		letter-spacing: -0.02em;
		text-align: center;
	}

	input[aria-invalid] {
		text-decoration: underline wavy var(--color-danger);
	}

	.unit {
		flex: none;
		color: var(--part-quiet);
		font-size: var(--text-section);
		font-weight: 600;
	}
</style>
