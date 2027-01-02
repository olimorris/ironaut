<!-- Changes the sizes of plate the person has. It starts afresh each time it's made. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import Button from '#lib/ui/Button.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import type { WeightUnit } from '#lib/weight.ts';
	import { platesFieldFor, readPlatesField } from './weight-fields.ts';

	interface Props {
		/** The plates the person has now, or the defaults. */
		platesKg: readonly number[];
		unit: WeightUnit;
		/** Called once they're saved. */
		onsaved: () => void;
	}

	let { platesKg, unit, onsaved }: Props = $props();

	// What the form opened with. A reload mustn't replace what's been typed.
	const opened = untrack(() => ({ platesKg, unit }));

	let plates = $state(platesFieldFor(opened.platesKg, opened.unit));
	let plateProblem = $state('');
	let formProblem = $state('');
	let isSending = $state(false);

	function check() {
		const result = readPlatesField(plates, opened.unit, opened.platesKg);
		plateProblem = 'problem' in result ? result.problem : '';
	}

	/** Sends the form, and keeps what was typed unless it worked. */
	const send = enhance<Record<string, unknown>, { problems: { plates: string } }>(({ cancel }) => {
		formProblem = '';
		check();
		if (plateProblem) return cancel();

		isSending = true;
		return async ({ result, update }) => {
			isSending = false;
			if (result.type === 'failure') {
				plateProblem = result.data?.problems.plates ?? '';
				return;
			}
			if (result.type === 'error') {
				formProblem = "Couldn't save. Check your connection and try again.";
				return;
			}
			await update({ reset: false });
			if (result.type === 'success') onsaved();
		};
	});
</script>

<form method="POST" action="?/plates" novalidate {@attach send}>
	<input type="hidden" name="unit" value={opened.unit} />
	<TextField
		variant="form"
		label="Plates ({opened.unit})"
		name="plates"
		hint="Enter each size once, with a space between sizes. All your barbells use them."
		bind:value={plates}
		autocomplete="off"
		error={plateProblem}
		onchange={check}
		oninput={() => (plateProblem = '')}
	/>
	<div class="problem" role="alert">{formProblem}</div>
	<Button type="submit" size="large" disabled={isSending}>Save</Button>
</form>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: var(--space-3-5);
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
