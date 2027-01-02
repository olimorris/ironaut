<!--
	The whole workout on one scrolling page, with the current set beside it on a wide screen. It only
	draws what `OnePageWorkout` gives it.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import Button from '#lib/ui/Button.svelte';
	import TwoPanes from '#lib/ui/TwoPanes.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import { FOCUS, type OnePageWorkout } from '../one-page.svelte.ts';
	import UnsentSets from '../UnsentSets.svelte';
	import CurrentSetPane from './CurrentSetPane.svelte';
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

<!--
	The current set is the first pane and the list, with its header, the second. Every layout has both,
	and CSS hides the first where there's no room beside or above the list.
-->
<TwoPanes>
	{#snippet first()}
		<CurrentSetPane {workout} />
	{/snippet}
	{#snippet second()}
		<TopBar {workout} bind:height={topHeight} />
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
			<!--
				Last, so that it moves nothing. Its place is kept, or the page would get shorter and move the
				rows of someone scrolled to the end.
			-->
			<UnsentSets count={workout.unsentSetCount} holdsPlace />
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
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	/*
	 * A bar joins the exercises of one superset, just inside their left edge. It's `::after` so that
	 * it's drawn over what's in them, and it has no `z-index`, so the top bar still covers it.
	 */
	.superset::after {
		content: '';
		position: absolute;
		top: var(--space-2);
		bottom: var(--space-2);
		left: calc(var(--space-3) - var(--section-bleed));
		width: 4px;
		border-radius: 2px;
		background: var(--color-main);
		pointer-events: none;
	}

	/* What takes the focus doesn't stop behind the top bar, or a message at the foot. */
	.sets :global(:is(li, input, button)) {
		scroll-margin-top: calc(var(--top-height) + var(--space-2));
		scroll-margin-bottom: calc(var(--room-message) + var(--space-2));
	}

	/* The first exercise starts right under the top bar. */
	:global(.two-panes:has(.current-set) > .pane:last-child) {
		gap: 0;
	}

	/* A phone, the closed folding phone and upright have the list alone. */
	:global(.two-panes:has(.current-set) > .pane:first-child) {
		display: none;
	}

	/* A folding phone open on its side: the current set ends at the fold, and fills its half. */
	:global(:root[data-layout='split'] .two-panes:has(.current-set) > .pane:first-child) {
		display: flex;
		padding: 0;
	}

	/* The list's header stays at the very top of its half. */
	:global(:root[data-layout='split'] .two-panes:has(.current-set) > .pane:last-child) {
		padding-top: 0;
	}

	/* A desktop too narrow for two columns: the current set is above the list, edge to edge. */
	@media (min-width: 768px) {
		:global(:root:not([data-layout='split']) .two-panes:has(.current-set) > .pane:first-child) {
			display: flex;
			margin: calc(-1 * var(--space-5)) calc(-1 * var(--page-side)) 0;
		}

		/* Rest and Finish are along the bottom here, unless the next rules move them. */
		:global(:root:not([data-layout='split']) main:has(.current-set)) {
			padding-bottom: calc(var(--room-bottom) + var(--space-5) + var(--room-message));
		}
	}

	/*
	 * A wider one: two halves that scroll by themselves, as on the open folding phone, so the current set
	 * stays in view. The frame is as tall as the screen.
	 */
	@media (min-width: 1000px) {
		:global(:root:not([data-layout='split']) .frame:has(.current-set)) {
			height: 100dvh;
		}

		:global(:root:not([data-layout='split']) .column:has(.current-set)) {
			min-height: 0;
		}

		:global(:root:not([data-layout='split']) main:has(.current-set)) {
			min-height: 0;
			padding: 0;
		}

		:global(:root:not([data-layout='split']) .two-panes:has(.current-set)) {
			display: grid;
			flex: 1;
			grid-template-columns: 50% minmax(0, 1fr);
			grid-template-rows: minmax(0, 1fr);
			gap: 0;
			min-height: 0;
		}

		:global(:root:not([data-layout='split']) .two-panes:has(.current-set) > .pane) {
			/* Or hidden text escapes it and stretches the page. */
			position: relative;
			overflow-y: auto;
			overscroll-behavior: contain;
		}

		:global(:root:not([data-layout='split']) .two-panes:has(.current-set) > .pane:first-child) {
			margin: 0;
		}

		:global(:root:not([data-layout='split']) .two-panes:has(.current-set) > .pane:last-child) {
			padding: 0 var(--page-side) calc(2rem + var(--safe-bottom) + var(--room-message));
		}
	}
</style>
