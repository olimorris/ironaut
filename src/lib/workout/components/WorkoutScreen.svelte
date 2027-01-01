<!--
	Draws the components in a setup's `screens.workout`. It only draws: the caller passes in every
	value and hears about every change, so a proposed layout can be shown with made-up values.
-->
<script lang="ts">
	import type { Component } from 'svelte';
	import { namedStyle } from './named-styles.ts';
	import { drawableComponents } from './registry.ts';
	import { planScreen, replacementFor, type PlannedComponent } from './screen-plan.ts';
	import type { WorkoutChanges, WorkoutComponentProps, WorkoutValues } from './types.ts';

	interface Props {
		/** The setup's `screens.workout`. It can be broken or missing, and a set can still be logged. */
		workout: unknown;
		values: WorkoutValues;
		changes: WorkoutChanges;
	}

	let { workout, values, changes }: Props = $props();

	let plan = $derived(planScreen(workout));
	let thrownKeys = $state<string[]>([]);

	function skip(thrown: PlannedComponent, error: unknown) {
		console.error(`Skipped the workout component ${thrown.entry.component}`, error);
		thrownKeys.push(thrown.key);
	}

	const drawableFor = ({ entry }: PlannedComponent) =>
		drawableComponents[entry.component] as Component<WorkoutComponentProps>;
</script>

{#snippet draw(planned: PlannedComponent)}
	{const Drawable = $derived(drawableFor(planned))}
	<div class="part" style={namedStyle(planned.entry)}>
		<Drawable
			options={planned.entry}
			{values}
			{changes}
			targetEditsWeight={plan.targetEditsWeight}
		/>
	</div>
{/snippet}

{#snippet drawSafely(planned: PlannedComponent)}
	<svelte:boundary onerror={(error) => skip(planned, error)}>
		{@render draw(planned)}
		{#snippet failed()}
			{const replacement = $derived(replacementFor(planned, plan, thrownKeys))}
			{#if replacement}
				<svelte:boundary onerror={(error) => skip(replacement, error)}>
					{@render draw(replacement)}
					{#snippet failed()}{/snippet}
				</svelte:boundary>
			{/if}
		{/snippet}
	</svelte:boundary>
{/snippet}

<div class={['workout-screen', { 'has-bottom': plan.bottom.length > 0 }]}>
	{#each plan.top as planned (planned.key)}
		{@render drawSafely(planned)}
	{/each}
	{#each plan.inline as planned (planned.key)}
		{@render drawSafely(planned)}
	{/each}
	{#if plan.bottom.length > 0}
		<div class="bottom">
			{#each plan.bottom as planned (planned.key)}
				{@render drawSafely(planned)}
			{/each}
		</div>
	{/if}
</div>

<style>
	.workout-screen,
	.bottom {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
		min-width: 0;
	}

	.part {
		min-width: 0;
	}

	/* A component with nothing to show leaves no gap, and no empty strip at the bottom. */
	.part:not(:has(:global(*))),
	.bottom:not(:has(.part > :global(*))) {
		display: none;
	}

	/* The box the guidance components draw in. */
	.part :global(:where(.panel)) {
		margin: 0;
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		background: var(--part-surface);
		color: var(--part-text);
		overflow-wrap: anywhere;
	}

	.part :global(.panel-label) {
		margin: 0;
		color: var(--part-quiet);
		font-size: var(--text-label);
		font-weight: 600;
	}

	/*
	 * Sticky and not fixed, so it stays inside this screen when it's shown as a preview. It reaches
	 * down through the safe area, or parts of the controls behind it would show below the button.
	 */
	.bottom {
		position: sticky;
		bottom: calc(var(--room-bottom) - var(--safe-bottom));
		z-index: 1;
		padding: var(--space-2) 0 calc(var(--space-2) + var(--safe-bottom));
		background: var(--color-bg);
	}

	/* A sticky element also keeps clear of its scroller's padding, so take off what TwoPanes adds. */
	:global(:root[data-layout='split'] .pane) .bottom {
		bottom: calc(-1 * (var(--space-7) + var(--room-bottom)));
	}

	/* A field scrolled into view, or reached with Tab, doesn't stop behind what's at the bottom. */
	.has-bottom > .part :global(:is(input, button, summary)) {
		scroll-margin-bottom: calc(var(--workout-large-control) + var(--space-7));
	}
</style>
