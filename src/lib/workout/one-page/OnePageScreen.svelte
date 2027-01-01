<!-- The whole workout on one scrolling page. It only draws what `OnePageWorkout` gives it. -->
<script lang="ts">
	import { tick } from 'svelte';
	import Button from '#lib/ui/Button.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import TwoPanes from '#lib/ui/TwoPanes.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import { FOCUS, type OnePageWorkout } from '../one-page.svelte.ts';
	import UnsentSets from '../UnsentSets.svelte';
	import ExerciseSets from './ExerciseSets.svelte';
	import Panels from './Panels.svelte';

	let { workout }: { workout: OnePageWorkout } = $props();

	let screen: HTMLElement;

	$effect(() => {
		const request = workout.focusRequest;
		// After the panel has closed, which puts the focus back where it was.
		if (request) {
			void tick().then(() =>
				screen.querySelector<HTMLElement>(`[data-focus="${request.target}"]`)?.focus()
			);
		}
	});
</script>

<TwoPanes>
	{#snippet first()}
		<PageHeader title={workout.dayName} />
		<!-- No gap below the header, so the place kept for the line adds only its own height. -->
		<div>
			<UnsentSets count={workout.unsentSetCount} holdsPlace />
		</div>
	{/snippet}
	{#snippet second()}
		<div class="sets" bind:this={screen}>
			<!-- Always here, because screen readers only announce changes to an alert they know. -->
			<div class="problem" role="alert">
				{#if workout.problem}<WarningBox title={workout.problem} />{/if}
			</div>
			{#each workout.exercises as exercise (exercise.key)}
				<ExerciseSets {workout} {exercise} />
			{/each}
			<Button
				variant="soft"
				size="large"
				data-focus={FOCUS.addExercise}
				onclick={() => workout.showPanel({ kind: 'add' })}
			>
				Add exercise
			</Button>
			<!-- Nothing that removes is on the page itself, so nothing like that is ever beside this. -->
			<div class="finish">
				<Button size="large" onclick={() => workout.finish()}>Finish workout</Button>
			</div>
		</div>
	{/snippet}
</TwoPanes>

<Panels {workout} />

<style>
	.sets {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	/* Leaves no gap in the page, and stays where screen readers can find it. */
	.problem:empty {
		position: absolute;
	}

	.finish {
		position: sticky;
		bottom: calc(var(--room-bottom) + var(--room-message));
		z-index: 1;
		display: flex;
		flex-direction: column;
		padding: var(--space-2) 0;
		background: var(--color-bg);
	}

	/* The pane's own padding already keeps clear of what's at the foot of the screen. */
	:global(:root[data-layout='split']) .finish {
		bottom: 0;
	}

	/* A control that takes the focus doesn't stop behind Finish. */
	.sets :global(:is(input, button)) {
		scroll-margin-bottom: 5rem;
	}
</style>
