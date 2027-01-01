<!-- A workout in progress. On a folding phone, the workout screen has the second half to itself. -->
<script lang="ts">
	import type { ActiveWorkout } from '#lib/workout/active-workout.svelte.ts';
	import { WorkoutScreen } from '#lib/workout/components/index.ts';
	import WorkoutControls from '#lib/workout/WorkoutControls.svelte';
	import UnsentSets from '#lib/workout/UnsentSets.svelte';
	import Button from '#lib/ui/Button.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import TwoPanes from '#lib/ui/TwoPanes.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';

	/** Null when no workout is in progress. */
	let { workout }: { workout: ActiveWorkout | null } = $props();

	/** The last exercise can end at the foot of the page, or of its half of a folding phone. */
	function scrollToTop(screen: HTMLElement) {
		window.scrollTo(0, 0);
		screen.closest('.pane')?.scrollTo(0, 0);
	}

	function giveStartingWeight(event: SubmitEvent) {
		event.preventDefault();
		workout?.giveStartingWeight();
	}
</script>

{#if workout === null}
	<PageHeader title="No workout in progress" />
	<Button size="large" href="/">Go to Today</Button>
{:else if workout.isFinished || !workout.currentSet}
	<div>
		<PageHeader title="Workout finished" />
		<UnsentSets count={workout.unsentSetCount} holdsPlace />
	</div>
	<Button size="large" href="/">Go to Today</Button>
{:else}
	{const currentSet = $derived(workout.currentSet)}
	{const lowestReps = $derived(currentSet.exercise.repRange[0])}
	<TwoPanes>
		{#snippet first()}
			<!-- Read out when the set or exercise changes, because the focus stays on Done. -->
			<div aria-live="polite">
				<PageHeader title={workout.exerciseName} />
				<p>{workout.dayName} · Set {currentSet.setNumber} of {currentSet.exercise.sets}</p>
			</div>
			<!-- No gap between them, so the place kept for the line adds only its own height. -->
			<div>
				<WorkoutControls {workout} />
				<UnsentSets count={workout.unsentSetCount} holdsPlace />
			</div>
		{/snippet}
		{#snippet second()}
			<!-- Drawn afresh only for a new exercise or equipment. Between sets, Done keeps the focus. -->
			{#key `${currentSet.position} ${workout.exerciseId} ${workout.equipmentId}`}
				<div {@attach scrollToTop}>
					{#if workout.needsStartingWeight}
						<form onsubmit={giveStartingWeight}>
							<TextField
								variant="form"
								label="Starting weight ({workout.values.unit})"
								hint="There's no history for this exercise on this equipment. Pick a weight you can lift for {lowestReps} reps, or 0 for bodyweight alone."
								inputmode="decimal"
								autocomplete="off"
								error={workout.problem ?? undefined}
								bind:value={workout.typedStartingWeight}
							/>
							<Button size="large" type="submit">Use this weight</Button>
						</form>
					{:else}
						<!-- Always here, because screen readers only announce changes to an alert they know. -->
						<div class="problem" role="alert">
							{#if workout.problem}<WarningBox title={workout.problem} />{/if}
						</div>
						<WorkoutScreen
							workout={workout.screen}
							values={workout.values}
							changes={workout.changes}
						/>
					{/if}
				</div>
			{/key}
		{/snippet}
	</TwoPanes>
{/if}

<style>
	p {
		margin: 0;
		color: var(--color-quiet);
	}

	form {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	/* In view wherever Done was pressed, because the setup decides where that is. */
	.problem {
		position: sticky;
		top: calc(var(--room-top) + var(--space-2));
		z-index: 1;
	}

	.problem:not(:empty) {
		margin-bottom: var(--gap-cards);
	}
</style>
