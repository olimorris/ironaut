<script lang="ts">
	import CountStepper from './CountStepper.svelte';
	import type { WorkoutComponentProps } from './types.ts';

	let { values, changes }: WorkoutComponentProps<'rep-stepper'> = $props();
</script>

<CountStepper label="Reps" value={values.reps} onChange={changes.onRepsChange} />
