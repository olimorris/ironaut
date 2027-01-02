<!-- A workout in progress. On a folding phone, what's being logged has the second half to itself. -->
<script lang="ts">
	import FinishScreen from './FinishScreen.svelte';
	import type { WorkoutOnScreen } from '#lib/workout/in-progress.ts';
	import OnePageScreen from '#lib/workout/one-page/OnePageScreen.svelte';
	import { OnePageWorkout } from '#lib/workout/one-page.svelte.ts';
	import { WorkoutScreen } from '#lib/workout/components/index.ts';
	import WorkoutControls from '#lib/workout/WorkoutControls.svelte';
	import UnsentSets from '#lib/workout/UnsentSets.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import TwoPanes from '#lib/ui/TwoPanes.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';

	/** Null when no workout is in progress. */
	let { workout: opened }: { workout: WorkoutOnScreen | null } = $props();

	let onePage = $derived(opened instanceof OnePageWorkout ? opened : null);
	/** The workout on the screen that shows one set at a time. */
	let workout = $derived(opened instanceof OnePageWorkout ? null : opened);

	/** The last exercise can end at the foot of the page, or of its half of a folding phone. */
	function scrollToTop(screen: HTMLElement) {
		window.scrollTo(0, 0);
		screen.closest('.pane')?.scrollTo(0, 0);
	}

	function giveStartingWeight(event: SubmitEvent) {
		event.preventDefault();
		workout?.giveStartingWeight();
	}

	let finished = $derived(
		opened && (opened.isFinished || (!onePage && !workout?.currentSet)) ? opened : null
	);
</script>

{#if opened === null}
	<PageHeader title="No workout in progress" />
	<Button size="large" href="/">Go to Today</Button>
{:else if finished?.summary}
	<FinishScreen summary={finished.summary} unsentSetCount={finished.unsentSetCount} />
{:else if finished}
	<!-- No working set was done, and Today couldn't be loaded. -->
	<div>
		<PageHeader title="Workout finished" />
		<UnsentSets count={finished.unsentSetCount} holdsPlace />
	</div>
	<Button size="large" href="/">Go to Today</Button>
{:else if onePage}
	<OnePageScreen workout={onePage} />
{:else if workout?.currentSet}
	{const currentSet = $derived(workout.currentSet)}
	{const lowestReps = $derived(currentSet.exercise.repRange[0])}
	<TwoPanes>
		{#snippet first()}
			<Card class="set-header">
				<!-- Read out when the set or exercise changes, because the focus stays on Done. -->
				<div aria-live="polite">
					<p>{workout.dayName} · Set {currentSet.setNumber} of {currentSet.exercise.sets}</p>
					<h1 class="type-current-exercise">{workout.exerciseName}</h1>
				</div>
				<!-- No gap between them, so the place kept for the line adds only its own height. -->
				<div class="actions">
					<WorkoutControls {workout} />
					<UnsentSets count={workout.unsentSetCount} holdsPlace />
				</div>
			</Card>
		{/snippet}
		{#snippet second()}
			<!-- Drawn afresh only for a new exercise or equipment. Between sets, Done keeps the focus. -->
			{#key `${currentSet.position} ${workout.exerciseId} ${workout.equipmentId}`}
				<div {@attach scrollToTop}>
					{#if workout.needsStartingWeight}
						<Card>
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
						</Card>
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

	h1 {
		overflow-wrap: break-word;
	}

	.actions {
		margin-top: var(--space-3);
	}

	/* Bands of the page's colour split the sections, here as between the parts of the screen. */
	:global(.two-panes:has(.set-header)),
	:global(.two-panes:has(.set-header) > .pane) {
		gap: var(--gap-cards);
	}

	/* The message is a flat section too. */
	.problem :global(.box) {
		margin: 0 calc(-1 * var(--section-bleed));
		padding: var(--space-3) var(--space-5);
		border-radius: var(--radius-section);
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
