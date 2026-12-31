<!-- Reps that are recorded but never count as full ones. -->
<script lang="ts">
	import CountStepper from './CountStepper.svelte';
	import type { WorkoutComponentProps } from './types.ts';

	let { values, changes }: WorkoutComponentProps<'extra-reps'> = $props();
</script>

<div class="extra-reps">
	<CountStepper label="Partials" value={values.partials} onChange={changes.onPartialsChange} />
	<CountStepper
		label="Rest-pause reps"
		value={values.restPauseReps}
		onChange={changes.onRestPauseRepsChange}
	/>
</div>

<style>
	/* Side by side where there's room for both. */
	.extra-reps {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
		gap: var(--gap-cards);
	}
</style>
