<!-- What a workout holds, with the button that starts it. -->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import { toLabel } from '#lib/ui/ExercisePicker.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import { formatConverted, type WeightUnit } from '#lib/weight.ts';
	import RestDayWarning from './RestDayWarning.svelte';
	import type { TodayView } from './today.ts';
	import type { ExercisePreview } from './workouts.ts';

	interface Props {
		open: boolean;
		/** The workout's name. */
		title: string;
		lastDone: string;
		exercises: readonly ExercisePreview[];
		unit: WeightUnit;
		shortRest: TodayView['shortRest'];
		/** While a workout is in progress, no other can be started. */
		isInProgress: boolean;
		problem: string | null;
		onstart: () => void;
		onclose: () => void;
	}

	let {
		open = $bindable(),
		title,
		lastDone,
		exercises,
		unit,
		shortRest,
		isInProgress,
		problem,
		onstart,
		onclose
	}: Props = $props();

	function describeSets({ sets, repRange: [min, max] }: ExercisePreview): string {
		const reps = min === max ? `${min}` : `${min} to ${max}`;
		return `${sets} ${sets === 1 ? 'set' : 'sets'} of ${reps} ${max === 1 ? 'rep' : 'reps'}`;
	}

	const describeTarget = ({ target }: ExercisePreview) =>
		target
			? `Next target: ${formatConverted(target.weight, unit)} x ${target.reps}`
			: 'Needs a starting weight';

	const describeExercise = (exercise: ExercisePreview) => [
		...(exercise.mainMuscles.length > 0 ? [exercise.mainMuscles.map(toLabel).join(', ')] : []),
		describeTarget(exercise)
	];
</script>

<Panel bind:open {title} detail={lastDone} {onclose}>
	{#if shortRest}
		<RestDayWarning {shortRest} />
	{/if}
	<Card as="ul" rows>
		{#each exercises as exercise, index (index)}
			<li>
				<ListRow
					title={exercise.name}
					detail={describeSets(exercise)}
					lines={describeExercise(exercise)}
				/>
			</li>
		{/each}
	</Card>
	{#if isInProgress}
		<Button size="large" href="/workout">Continue workout</Button>
	{:else}
		<!-- Always here, because screen readers only announce changes to an alert they know about. -->
		<div role="alert">
			{#if problem}<WarningBox title={problem} />{/if}
		</div>
		<Button size="large" onclick={onstart}>Start {title}</Button>
	{/if}
</Panel>

<style>
	/* Leaves no gap in the panel, and stays where screen readers can find it. */
	[role='alert']:empty {
		position: absolute;
	}
</style>
