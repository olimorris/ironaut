<!-- The whole workout on one scrolling page. It only draws what `OnePageWorkout` gives it. -->
<script lang="ts">
	import { tick } from 'svelte';
	import Button from '#lib/ui/Button.svelte';
	import TwoPanes from '#lib/ui/TwoPanes.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import { FOCUS, type OnePageWorkout } from '../one-page.svelte.ts';
	import UnsentSets from '../UnsentSets.svelte';
	import ExerciseSets from './ExerciseSets.svelte';
	import Panels from './Panels.svelte';
	import TopBar from './TopBar.svelte';

	let { workout }: { workout: OnePageWorkout } = $props();

	let screen: HTMLElement;
	/** The height of the top bar, in pixels. */
	let topHeight = $state(0);

	/** Scrolls the field that has the focus, or a weight or reps button, out from under the bars. */
	function keepFocusedSetClear() {
		const focused = document.activeElement;
		const isNumber = focused?.matches('input, [aria-haspopup="dialog"]');
		if (!focused || !isNumber || !screen.contains(focused)) return;
		(focused.closest('li') ?? focused).scrollIntoView({ block: 'nearest' });
	}

	$effect(() => {
		// The top bar grows when its words wrap, and can then cover the set.
		if (topHeight) keepFocusedSetClear();
	});

	$effect(() => {
		const request = workout.focusRequest;
		// After the panel has closed, which puts the focus back where it was.
		if (request) void tick().then(() => focusShown(request.target));
	});

	/** A weight or reps is marked on its field and its button, and the layout shows only one. */
	function focusShown(target: string) {
		// The rest control is in the top bar, outside the sets.
		const marked = document.querySelectorAll<HTMLElement>(`[data-focus="${target}"]`);
		[...marked].find((element) => element.checkVisibility())?.focus();
	}
</script>

<!-- An on-screen keyboard can make the page shorter. -->
<svelte:window onresize={keepFocusedSetClear} />

<TwoPanes>
	{#snippet first()}
		<TopBar {workout} bind:height={topHeight} />
		<!-- No gap below the top bar, so the place kept for the line adds only its own height. -->
		<div>
			<UnsentSets count={workout.unsentSetCount} holdsPlace />
		</div>
	{/snippet}
	{#snippet second()}
		<div
			class="sets"
			bind:this={screen}
			onfocusin={keepFocusedSetClear}
			style:--top-height="{topHeight}px"
		>
			<!-- Always here, because screen readers only announce changes to an alert they know. -->
			<div class="problem" role="alert">
				{#if workout.problem}<WarningBox title={workout.problem} />{/if}
			</div>
			{#each workout.groups as group (group.key)}
				{#if group.isSuperset}
					<div class="superset" role="group" aria-label="Superset">
						{#each group.exercises as exercise (exercise.key)}
							<ExerciseSets {workout} {exercise} />
						{/each}
					</div>
				{:else}
					<ExerciseSets {workout} exercise={group.exercises[0]} />
				{/if}
			{/each}
			<Button
				variant="soft"
				size="large"
				data-focus={FOCUS.addExercise}
				onclick={() => workout.showPanel({ kind: 'add' })}
			>
				Add exercise
			</Button>
		</div>
	{/snippet}
</TwoPanes>

<Panels {workout} />

<style>
	.sets {
		/*
		 * Holds what's positioned for screen readers only. In a pane it would otherwise make the whole
		 * page scroll, and take the screen out of view.
		 */
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	/* Leaves no gap in the page, and stays where screen readers can find it. */
	.problem:empty {
		position: absolute;
	}

	/* Here because `Card` draws the element, so only a rule under `.sets` can keep to this screen. */
	.sets :global(.exercise) {
		--set-columns: 2.25rem minmax(0, 1fr) 4.875rem 4.125rem 3rem;

		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.superset {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	/* What takes the focus doesn't stop behind the top bar, or a message at the foot. */
	.sets :global(:is(li, input, button)) {
		scroll-margin-top: calc(var(--top-height) + var(--space-2));
		scroll-margin-bottom: calc(var(--room-message) + var(--space-2));
	}

	/* The top bar is in the other pane. */
	:global(:root[data-layout='split']) .sets :global(:is(li, input, button)) {
		scroll-margin-top: var(--space-2);
	}
</style>
