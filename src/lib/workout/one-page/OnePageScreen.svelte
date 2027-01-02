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
	import RestTimer from './RestTimer.svelte';

	let { workout }: { workout: OnePageWorkout } = $props();

	const uid = $props.id();

	let screen: HTMLElement;
	/** The height of what stays at the foot of the screen, in pixels. */
	let footHeight = $state(0);

	/** Scrolls the set whose field has the focus out from under the foot, if it's there. */
	function keepFocusedSetClear() {
		const focused = document.activeElement;
		if (!focused?.matches('input') || !screen.contains(focused)) return;
		focused.closest('li')?.scrollIntoView({ block: 'nearest' });
	}

	$effect(() => {
		// The foot grows when a rest starts, and can then cover the set.
		if (footHeight) keepFocusedSetClear();
	});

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

<!-- An on-screen keyboard can make the page shorter. -->
<svelte:window onresize={keepFocusedSetClear} />

<TwoPanes>
	{#snippet first()}
		<PageHeader title={workout.dayName} />
		<!-- No gap below the header, so the place kept for the line adds only its own height. -->
		<div>
			<UnsentSets count={workout.unsentSetCount} holdsPlace />
		</div>
	{/snippet}
	{#snippet second()}
		<div
			class="sets"
			bind:this={screen}
			onfocusin={keepFocusedSetClear}
			style:--foot-height="{footHeight}px"
		>
			<!-- Always here, because screen readers only announce changes to an alert they know. -->
			<div class="problem" role="alert">
				{#if workout.problem}<WarningBox title={workout.problem} />{/if}
			</div>
			{#each workout.groups as group (group.key)}
				{#if group.isSuperset}
					<div class="superset" role="group" aria-labelledby="{uid}-{group.key}">
						<p id="{uid}-{group.key}">Superset</p>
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
			<!-- Nothing that removes is on the page itself, so nothing like that is ever beside Finish. -->
			<div class="foot" bind:offsetHeight={footHeight}>
				<RestTimer {workout} />
				<div class="actions">
					{#if !workout.restTimeLeft}
						<Button
							variant="outlined"
							size="large"
							data-focus={FOCUS.startRest}
							onclick={() => workout.startRest()}
						>
							Start rest
						</Button>
					{/if}
					<Button size="large" class="finish" onclick={() => workout.finish()}>
						Finish workout
					</Button>
				</div>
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

	/* A line down the side holds a superset's exercises together. */
	.superset {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	/* On a phone it's over the cards' own padding, at the edge they reach. */
	.superset::before {
		content: '';
		position: absolute;
		top: 0;
		bottom: 0;
		left: calc(-1 * var(--section-bleed));
		width: 3px;
		background: var(--color-main);
	}

	.superset p {
		margin: 0;
		font-weight: 700;
	}

	.foot {
		position: sticky;
		bottom: calc(var(--room-bottom) + var(--room-message));
		z-index: 1;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		/* As wide as the sections that scroll under it. */
		margin: 0 calc(-1 * var(--section-bleed));
		padding: var(--space-2) var(--section-bleed);
		background: var(--color-bg);
	}

	/* The pane's own padding already keeps clear of what's at the foot of the screen. */
	:global(:root[data-layout='split']) .foot {
		bottom: 0;
	}

	.actions {
		display: flex;
		gap: var(--space-2);
	}

	.actions :global(.finish) {
		flex: 1;
	}

	/* What takes the focus doesn't stop behind the foot. */
	.sets :global(:is(li, input, button)) {
		scroll-margin-bottom: calc(var(--foot-height) + var(--room-message) + var(--space-2));
	}

	/* The foot is also above the pane's padding. */
	:global(:root[data-layout='split']) .sets :global(:is(li, input, button)) {
		scroll-margin-bottom: calc(
			var(--foot-height) + var(--space-7) + var(--room-message) + var(--space-2)
		);
	}

	@media (min-width: 768px) {
		:global(:where(:root:not([data-layout='split']))) .superset {
			padding-left: var(--space-3);
		}
	}
</style>
