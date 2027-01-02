<!-- Step 1: the file and the unit of its weights. -->
<script lang="ts">
	import { untrack } from 'svelte';
	import { readStrongExport, type StrongImport } from '#lib/strong/index.ts';
	import Card from '#lib/ui/Card.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Switch from '#lib/ui/Switch.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import { WEIGHT_UNITS, type WeightUnit } from '#lib/weight.ts';
	import { MAX_FILE_BYTES, TOO_BIG } from './upload.ts';

	export interface ReadFile {
		file: File;
		text: string;
		read: Extract<StrongImport, { ok: true }>;
	}

	interface Props {
		/** The file chosen before, when they've come back to this step. */
		file: File | undefined;
		unit: WeightUnit;
		onread: (read: ReadFile) => void;
	}

	let { file = $bindable(), unit = $bindable(), onread }: Props = $props();

	const [kg, lb] = WEIGHT_UNITS.map((unit) => ({ value: unit, label: unit }));

	let problem = $state('');
	let isReading = $state(false);
	// Coming back to this step makes the field again, so it no longer shows the file.
	let isFieldEmpty = $state(untrack(() => file !== undefined));

	function choose(input: HTMLInputElement) {
		file = input.files?.[0] ?? file;
		isFieldEmpty = !input.files?.length && file !== undefined;
		problem = '';
	}

	/** What's wrong with the file, or undefined once it has been read. */
	async function findProblem(chosen: File) {
		if (chosen.size > MAX_FILE_BYTES) return TOO_BIG;
		let text: string;
		try {
			text = await chosen.text();
		} catch {
			return "The file couldn't be opened. Choose it again.";
		}
		const read = readStrongExport(text, unit);
		if (!read.ok) {
			return `${read.problem} In Strong, export your data again, then choose that file.`;
		}
		if (read.workouts.length === 0) {
			const first = read.unreadableRows[0];
			const why = first ? ` Row ${first.row}: ${first.message}.` : '';
			return `This file has no sets Ironaut can import.${why} Choose another file.`;
		}
		onread({ file: chosen, text, read });
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!file) {
			problem = 'Choose the file you exported from Strong.';
			return;
		}
		isReading = true;
		problem = (await findProblem(file)) ?? '';
		isReading = false;
	}
</script>

<Card>
	<p>
		In the Strong app, open its settings and choose <strong>Export Strong Data</strong>. Save the
		file, then choose it here. You'll see what would be added before anything is.
	</p>
</Card>

<Card>
	<form onsubmit={submit}>
		<div class="field">
			<label for="strong-file">File exported from Strong</label>
			<input
				id="strong-file"
				type="file"
				accept=".csv,text/csv,text/comma-separated-values,text/plain"
				disabled={isReading}
				onchange={(event) => choose(event.currentTarget)}
			/>
			{#if file && isFieldEmpty}
				<p>Chosen: {file.name}</p>
			{/if}
		</div>

		<div class="field">
			<span>Weights in the file</span>
			<Switch label="Weights in the file" options={[kg, lb]} bind:value={unit} />
			<p>Choose the unit you used in Strong. This doesn't change your unit in Settings.</p>
		</div>

		{#if problem}
			<WarningBox title="That file can't be imported" role="alert">{problem}</WarningBox>
		{/if}

		<Button type="submit" size="large" disabled={isReading}>Continue</Button>
	</form>
</Card>

<style>
	form,
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	form {
		gap: var(--gap-sections);
	}

	label,
	span {
		font-weight: 600;
	}

	p {
		margin: 0;
		color: var(--color-quiet);
		overflow-wrap: anywhere;
	}

	input {
		max-width: 100%;
		min-height: var(--tap);
	}

	input::file-selector-button {
		min-height: var(--tap);
		margin-right: var(--space-3);
		padding: 0 var(--space-4);
		border: 1.5px solid var(--color-field);
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--color-text);
		font: inherit;
		font-weight: 700;
		cursor: pointer;
	}
</style>
