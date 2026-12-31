<!-- A count of reps, which goes up and down by one. -->
<script lang="ts">
	import NumberStepper from './NumberStepper.svelte';

	interface Props {
		/** What's counted, as in "Partials". */
		label: string;
		value: number | null;
		onChange: (value: number | null) => void;
	}

	let { label, value, onChange }: Props = $props();

	let countedThing = $derived(label.toLowerCase());
</script>

<NumberStepper
	{label}
	{value}
	spokenUnit={countedThing}
	nextDown={value ? value - 1 : null}
	nextUp={(value ?? 0) + 1}
	downLabel="Fewer {countedThing}"
	upLabel="More {countedThing}"
	{onChange}
/>
