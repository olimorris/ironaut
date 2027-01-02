<!-- Adds a piece of equipment, or changes and removes one. It starts afresh each time it's made. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import { untrack } from 'svelte';
	import type { Equipment } from '#lib/equipment/index.ts';
	import { EQUIPMENT_TYPES } from '#lib/exercises/index.ts';
	import Button from '#lib/ui/Button.svelte';
	import ChoiceChips from '#lib/ui/ChoiceChips.svelte';
	import Switch from '#lib/ui/Switch.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import type { WeightUnit } from '#lib/weight.ts';
	import {
		barFieldFor,
		describeEvery,
		fieldsFor,
		readForm,
		shortfall,
		type FieldName,
		type Problems
	} from './weight-fields.ts';

	interface Props {
		/** The piece being changed. Without it, the form adds one. */
		piece?: Equipment;
		unit: WeightUnit;
		/** It's the person's only piece of its type. */
		isLastOfType?: boolean;
		/** Called with what happened, once it's saved. */
		ondone: (text: string) => void;
	}

	let { piece, unit, isLastOfType = false, ondone }: Props = $props();

	const uid = $props.id();

	// What the form opened with. A reload mustn't replace what's been typed.
	const opened = untrack(() => ({ piece, unit }));

	let name = $state(opened.piece?.name ?? '');
	let types = $state<string[]>(opened.piece ? [opened.piece.type] : []);
	let fields = $state({
		...fieldsFor(opened.piece?.weights, opened.unit),
		bar: barFieldFor(opened.piece?.barKg, opened.unit)
	});

	let result = $derived(
		readForm({ ...fields, name, type: types[0] ?? '' }, opened.unit, opened.piece)
	);
	/** The weights as they'd be saved, once the weight fields make sense. */
	let preview = $derived.by(() => {
		// The name, type and bar don't change the weights, so stand-ins let them show before those are
		// filled in. A machine has no bar.
		const read = readForm(
			{ ...fields, name: 'Preview', type: 'machine' },
			opened.unit,
			opened.piece
		);
		return read.value?.weights;
	});

	/** The problems on show. A field's appears once it's been left, and goes while it's retyped. */
	let problems = $state<Problems>({});
	let formProblem = $state('');
	let isSending = $state(false);
	let isConfirmingRemoval = $state(false);

	function check(event: Event) {
		const left = (event.target as HTMLInputElement).name as FieldName;
		const found: Problems = result.problems ?? {};
		for (const field of Object.keys(problems) as FieldName[]) {
			if (!found[field]) delete problems[field];
		}
		for (const [field, message] of Object.entries(found) as [FieldName, string][]) {
			// Leaving one field can make another wrong, such as a highest weight below the lowest.
			const isFilled = field in fields && fields[field as keyof typeof fields] !== '';
			if (field === left || isFilled) problems[field] = message;
		}
	}

	const retype = (event: Event) =>
		delete problems[(event.target as HTMLInputElement).name as FieldName];

	/** Sends a form, and keeps what was typed unless it worked. */
	const send = (describeDone: () => string, isChecked: boolean) =>
		enhance<Record<string, unknown>, { problems: Problems; message?: string }>(({ cancel }) => {
			formProblem = '';
			if (isChecked && result.problems) {
				problems = result.problems;
				return cancel();
			}
			isSending = true;
			return async ({ result, update }) => {
				isSending = false;
				if (result.type === 'failure') {
					problems = result.data?.problems ?? {};
					formProblem = result.data?.message ?? '';
					// The piece was removed elsewhere, so the list here is out of date.
					if (result.status === 404) {
						isConfirmingRemoval = false;
						await refreshAll();
					}
					return;
				}
				if (result.type === 'error') {
					formProblem = "Couldn't save. Check your connection and try again.";
					return;
				}
				await update({ reset: false });
				if (result.type === 'success') ondone(describeDone());
			};
		});
</script>

<form
	method="POST"
	action={piece ? '?/change' : '?/add'}
	novalidate
	onchange={check}
	oninput={retype}
	{@attach send(() => (piece ? `Saved ${name.trim()}.` : `Added ${name.trim()}.`), true)}
>
	<input type="hidden" name="unit" value={opened.unit} />
	{#if piece}
		<input type="hidden" name="id" value={piece.id} />
	{/if}

	<TextField
		variant="form"
		label="Name"
		name="name"
		bind:value={name}
		autocomplete="off"
		error={problems.name}
	/>

	{#if !piece}
		<ChoiceChips
			legend="Equipment type"
			name="type"
			type="radio"
			options={EQUIPMENT_TYPES}
			bind:chosen={types}
			error={problems.type}
		/>
	{/if}

	{#if types[0] === 'barbell'}
		<TextField
			variant="form"
			label="Bar weight ({opened.unit})"
			name="bar"
			hint="What the bar weighs on its own, without plates."
			bind:value={fields.bar}
			inputmode="decimal"
			autocomplete="off"
			error={problems.bar}
		/>
	{/if}

	<Switch
		label="How to give the weights"
		name="kind"
		options={[
			{ value: 'range', label: 'Even steps' },
			{ value: 'list', label: 'Exact list' }
		]}
		bind:value={fields.kind}
		onchange={() => (problems = {})}
	/>

	<!-- Both are always here, so switching between them keeps what was typed. -->
	<div class="range" hidden={fields.kind !== 'range'}>
		<TextField
			variant="form"
			label="Lowest ({opened.unit})"
			name="lowest"
			bind:value={fields.lowest}
			inputmode="decimal"
			autocomplete="off"
			error={problems.lowest}
		/>
		<TextField
			variant="form"
			label="Highest ({opened.unit})"
			name="highest"
			bind:value={fields.highest}
			inputmode="decimal"
			autocomplete="off"
			error={problems.highest}
		/>
		<TextField
			variant="form"
			label="Step ({opened.unit})"
			name="step"
			bind:value={fields.step}
			inputmode="decimal"
			autocomplete="off"
			error={problems.step}
		/>
	</div>

	<div class="list" hidden={fields.kind !== 'list'}>
		<label for="{uid}-list">Weights ({opened.unit})</label>
		<p id="{uid}-list-hint">
			Separate them with spaces or new lines. A comma needs a space after it: 5, 7.5, 12.
		</p>
		<textarea
			id="{uid}-list"
			name="list"
			rows="3"
			bind:value={fields.list}
			aria-describedby="{uid}-list-hint {uid}-list-error"
			aria-invalid={problems.list ? 'true' : undefined}></textarea>
		<div id="{uid}-list-error" class="problem" role="alert">{problems.list}</div>
	</div>

	<section aria-labelledby="{uid}-preview">
		<h3 id="{uid}-preview">Resulting weights</h3>
		{#if preview}
			{const short = $derived(shortfall(preview, opened.unit))}
			<p class="weights">{describeEvery(preview, opened.unit)}</p>
			{#if short}<p>{short}</p>{/if}
		{:else}
			<p>They show here once the weights above are filled in correctly.</p>
		{/if}
	</section>

	<div class="problem" role="alert">{formProblem}</div>
	<Button type="submit" size="large" disabled={isSending}>
		{piece ? 'Save' : 'Add equipment'}
	</Button>
</form>

{#if piece}
	<form method="POST" action="?/remove" {@attach send(() => `Removed ${piece.name}.`, false)}>
		<input type="hidden" name="id" value={piece.id} />
		{#if isConfirmingRemoval}
			<WarningBox title="Remove {piece.name}?" role="alert">
				You can't undo this.
				{#if isLastOfType}
					It's your only {piece.type} equipment, so you'll have none until you add some.
				{/if}
			</WarningBox>
			<Button type="submit" variant="delete" size="large" disabled={isSending}>Yes, remove</Button>
			<Button variant="outlined" size="large" onclick={() => (isConfirmingRemoval = false)}>
				Keep it
			</Button>
		{:else}
			<Button variant="delete" size="large" onclick={() => (isConfirmingRemoval = true)}>
				Remove
			</Button>
		{/if}
	</form>
{/if}

<style>
	form,
	.range,
	.list,
	section {
		display: flex;
		flex-direction: column;
		gap: var(--space-3-5);
	}

	.list,
	section {
		gap: var(--space-1-5);
	}

	.range[hidden],
	.list[hidden] {
		display: none;
	}

	label,
	h3 {
		margin: 0;
		font-size: var(--text-label);
		font-weight: 600;
	}

	textarea {
		width: 100%;
		padding: var(--space-3) var(--space-3-5);
		border: 1.5px solid var(--color-field);
		border-radius: var(--radius-input);
		background: var(--color-track);
		color: var(--color-text);
		font: inherit;
		font-size: var(--text-section);
		resize: vertical;
	}

	textarea[aria-invalid] {
		border: 2px solid var(--color-danger);
	}

	p {
		margin: 0;
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	.weights {
		color: var(--color-text);
		font-size: var(--text-body);
		overflow-wrap: anywhere;
	}

	.problem {
		color: var(--color-danger);
		font-size: var(--text-label);
		font-weight: 600;
	}

	.problem:empty {
		display: none;
	}
</style>
