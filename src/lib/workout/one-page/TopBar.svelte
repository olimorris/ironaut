<!--
	How the workout is going, which stays in view while the sets scroll. It holds the workout bar, which
	CSS puts at its right on a wide desktop, and at the foot or side of the screen elsewhere.
-->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import type { OnePageWorkout } from '../one-page.svelte.ts';
	import WorkoutBar from './WorkoutBar.svelte';

	let { workout, height = $bindable(0) }: { workout: OnePageWorkout; height?: number } = $props();

	$effect(() => {
		workout.readClock();
		const ticking = setInterval(() => workout.readClock(), 250);
		return () => clearInterval(ticking);
	});
</script>

<!-- Catches up at once on coming back, without waiting for the next tick. -->
<svelte:document onvisibilitychange={() => workout.readClock()} />
<svelte:window onpageshow={() => workout.readClock()} />

<header class="top-bar" bind:offsetHeight={height}>
	<Button variant="round" label="Back to Today" href="/" class="back">
		<Icon name="down" />
	</Button>
	<div class="title">
		<h1 class="type-section-heading">{workout.dayName}</h1>
		<!-- Not a live region, so the time isn't read out as it changes. -->
		<p class="type-secondary">{workout.timeSoFar} · {workout.progress}</p>
	</div>
	<!-- `aria-disabled`, because `disabled` would drop the focus of someone using a keyboard. -->
	<Button
		variant="round"
		label="Undo last set"
		aria-disabled={!workout.canUndoLastSet}
		class="undo"
		onclick={() => workout.undoLastSet()}
	>
		<Icon name="undo" />
	</Button>
	<Button
		variant="round"
		label="Workout options"
		onclick={() => workout.showPanel({ kind: 'options' })}
	>
		<Icon name="options" />
	</Button>
	<WorkoutBar {workout} />
</header>

<style>
	.top-bar {
		position: sticky;
		top: var(--room-top);
		z-index: 1;
		display: flex;
		align-items: center;
		gap: var(--space-1);
		margin: 0 calc(-1 * var(--page-side));
		padding: var(--space-1) var(--page-side);
		background: var(--color-bg);
	}

	/* The pane it's in scrolls, and starts below the status bar. */
	:global(:root[data-layout='split']) .top-bar {
		top: 0;
	}

	/* The icon lines up with the page's edge, not the space around it that can be tapped. */
	.top-bar > :global(.back) {
		margin-left: calc(-1 * var(--space-2));
	}

	.top-bar > :global(.undo[aria-disabled='true']) {
		color: var(--color-quiet);
		cursor: default;
	}

	.title {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	p {
		margin: 0;
		color: var(--color-quiet);
	}

	/*
	 * Beside the current set: rest and Finish are in this half of the page, and go under the name when
	 * there isn't room for both. The half scrolls, not the page.
	 */
	@media (min-width: 1000px) {
		:global(:where(:root:not([data-layout='split']))) .top-bar {
			top: 0;
			flex-wrap: wrap;
		}

		:global(:where(:root:not([data-layout='split']))) .title {
			flex-basis: 6rem;
		}
	}
</style>
