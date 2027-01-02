<!-- A set's weight and reps: short on screen, and with its units for a screen reader. -->
<script lang="ts">
	import type { WorkoutSet } from '#lib/history/index.ts';
	import type { WeightUnit } from '#lib/weight.ts';
	import { describeLift, writeLift } from './history-text.ts';

	let { set, unit }: { set: WorkoutSet; unit: WeightUnit } = $props();

	let shown = $derived(writeLift(set, unit));
	let spoken = $derived(describeLift(set, unit));
</script>

{#if shown === spoken}
	<span class="type-table-number">{shown}</span>
{:else}
	<span class="lift">
		<span class="type-table-number" aria-hidden="true">{shown}</span>
		<span class="visually-hidden">{spoken}</span>
	</span>
{/if}

<style>
	/* Keeps the hidden words where the shown ones are. */
	.lift {
		position: relative;
	}
</style>
