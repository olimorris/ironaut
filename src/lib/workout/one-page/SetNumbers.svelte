<!-- What's in the panel for a set's weight and reps, which a phone uses instead of typing in the row. -->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import { namedStyle } from '../components/named-styles.ts';
	import NumberStepper from '../components/NumberStepper.svelte';
	import type { OnePageWorkout, SetRow } from '../one-page.svelte.ts';

	let { workout, row }: { workout: OnePageWorkout; row: SetRow } = $props();
</script>

<div class="set-numbers" style={namedStyle({ size: 'large' })}>
	<NumberStepper
		label="Weight"
		{...row.weightStepper}
		unit={workout.unit}
		spokenUnit={workout.unit}
		downLabel="Less weight"
		upLabel="More weight"
		allowDecimals
		onChange={(weight) => workout.setWeight(row.id, weight)}
	/>
	<NumberStepper
		label="Reps"
		{...row.repsStepper}
		spokenUnit="reps"
		downLabel="Fewer reps"
		upLabel="More reps"
		onChange={(reps) => workout.setReps(row.id, reps)}
	/>
	<!-- Always here, because screen readers only announce changes to an alert they know about. -->
	<div class="problem" role="alert">
		{#if row.problem}<WarningBox title={row.problem} />{/if}
	</div>
	<Button size="large" onclick={() => workout.saveSetFromPanel()}>Done, save set</Button>
</div>

<style>
	.set-numbers {
		display: flex;
		flex-direction: column;
		gap: var(--space-3-5);
	}

	/* Leaves no gap, and stays where screen readers can find it. */
	.problem:empty {
		position: absolute;
	}

	/* The last result sits beside the set's name, and under it where there isn't room. */
	:global(.panel:has(.set-numbers) > header > div) {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: var(--space-3);
	}

	:global(.panel:has(.set-numbers) > header p) {
		margin: 0;
	}
</style>
