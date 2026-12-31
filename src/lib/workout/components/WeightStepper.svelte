<script lang="ts">
	import NumberStepper from './NumberStepper.svelte';
	import type { WorkoutChanges, WorkoutValues } from './types.ts';

	let { values, changes }: { values: WorkoutValues; changes: WorkoutChanges } = $props();
</script>

<NumberStepper
	label="Weight"
	value={values.weight}
	unit={values.unit}
	spokenUnit={values.unit}
	nextDown={values.nextWeightDown}
	nextUp={values.nextWeightUp}
	downLabel="Less weight"
	upLabel="More weight"
	allowDecimals
	onChange={changes.onWeightChange}
/>
