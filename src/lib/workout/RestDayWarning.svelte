<!-- Advice for someone who has had less rest than their setup asks for. -->
<script lang="ts">
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import type { TodayView } from './today.ts';

	let { shortRest }: { shortRest: NonNullable<TodayView['shortRest']> } = $props();

	const countDays = (count: number, kind: string) =>
		`${count} ${kind} ${count === 1 ? 'day' : 'days'}`;

	let advice = $derived.by(() => {
		const { fullDaysRested, minRestDays } = shortRest;
		const rested = fullDaysRested === 0 ? 'no full days' : countDays(fullDaysRested, 'full');
		return `You've had ${rested} of rest since your last workout. Your setup asks for ${countDays(minRestDays, 'rest')}, but you can still start.`;
	});
</script>

<WarningBox title="Rest day">
	<p>{advice}</p>
</WarningBox>

<style>
	p {
		margin: 0;
	}
</style>
