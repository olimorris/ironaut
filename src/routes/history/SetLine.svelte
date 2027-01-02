<!-- One set's line: what kind it is, its result, and anything else there is to say about it. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { WorkoutSet } from '#lib/history/index.ts';
	import type { WeightUnit } from '#lib/weight.ts';
	import { describeExtraReps, describeKind } from './history-text.ts';
	import { sendStateText, type SendState } from './history-view.ts';
	import Lift from './Lift.svelte';

	interface Props {
		set: WorkoutSet;
		unit: WeightUnit;
		sendState: SendState;
		/** A button at the end of the line. */
		end?: Snippet;
	}

	let { set, unit, sendState, end }: Props = $props();

	let notes = $derived([describeExtraReps(set), sendStateText(sendState)].filter(Boolean));
</script>

<div class="line">
	<span class="facts">
		<span class="words">
			<span class={{ warmup: set.isWarmup }}>{describeKind(set)}</span>
			{#each notes as note (note)}
				<span class="note">{note}</span>
			{/each}
		</span>
		<span class="result"><Lift {set} {unit} /></span>
	</span>
	{@render end?.()}
</div>

<style>
	.line {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: var(--height-row);
		padding: var(--space-2) 0;
		overflow-wrap: anywhere;
	}

	.facts {
		flex: 1;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-width: 0;
	}

	.words {
		flex: 1;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.warmup,
	.note {
		color: var(--color-quiet);
	}

	.note {
		font-size: var(--text-second);
	}

	.result {
		white-space: nowrap;
	}

	/* In a narrow column the result goes under the words, to leave both room beside the button. */
	@container (max-width: 15rem) {
		.facts {
			flex-direction: column;
			align-items: flex-start;
			gap: 0;
		}
	}
</style>
