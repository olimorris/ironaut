<!-- The weight and reps to beat. It's also how to change the weight when the screen has no stepper. -->
<script lang="ts">
	import { formatWeight, NO_WEIGHT_YET, targetText } from './target-text.ts';
	import type { WorkoutComponentProps } from './types.ts';
	import WeightStepper from './WeightStepper.svelte';

	let { options, values, changes, targetEditsWeight }: WorkoutComponentProps<'target'> = $props();

	const uid = $props.id();

	/** As the editor it shows the weight that will be logged, so that an edit can be seen. */
	let shownWeight = $derived(targetEditsWeight ? values.weight : values.targetWeight);
	let text = $derived(targetText(options.wording, shownWeight, values));
	let wordingHidesWeight = $derived(
		options.wording !== undefined &&
			options.wording.trim() !== '' &&
			!options.wording.includes('{weight}')
	);

	let opened = $state(false);
	/** With no weight there's nothing to do but enter one. */
	let isOpen = $derived(opened || values.weight === null);

	function changeWeight(weight: number | null) {
		// Stays open once the first digit gives it a weight.
		opened = true;
		changes.onWeightChange(weight);
	}
</script>

{#if targetEditsWeight}
	<div class="editor">
		<button
			type="button"
			class="target"
			aria-expanded={isOpen}
			aria-controls="{uid}-weight"
			onclick={() => (opened = !isOpen)}
		>
			<span class="words">{text}</span>
			{#if wordingHidesWeight && values.weight !== null}
				<span class="hint">{formatWeight(values.weight, values.unit)}</span>
			{/if}
			{#if text !== NO_WEIGHT_YET}
				<span class="hint">Change weight</span>
			{/if}
		</button>
		<div id="{uid}-weight" hidden={!isOpen}>
			<WeightStepper {values} changes={{ ...changes, onWeightChange: changeWeight }} />
		</div>
	</div>
{:else}
	<p class="target words">{text}</p>
{/if}

<style>
	.editor {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.target {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		width: 100%;
		min-height: var(--part-control);
		margin: 0;
		padding: 0;
		color: var(--part-text);
		text-align: center;
	}

	button.target {
		border: 0;
		background: transparent;
		touch-action: manipulation;
	}

	.words {
		max-width: 100%;
		font-family: var(--font-title);
		font-size: var(--part-words);
		font-stretch: 116%;
		font-variant-numeric: tabular-nums;
		font-weight: 700;
		line-height: 1.2;
		overflow-wrap: anywhere;
	}

	button .hint:last-child {
		color: var(--part-icon);
	}

	.hint {
		color: var(--part-quiet);
		font-size: var(--text-label);
		font-weight: 600;
	}
</style>
