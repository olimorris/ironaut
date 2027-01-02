<!--
	The set to do next, beside the list on a wide screen. Its row in the list shows the same set. It only
	draws what `OnePageWorkout` gives it, and `OnePageScreen` decides which layouts show it.
-->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import { namedStyle } from '../components/named-styles.ts';
	import NumberStepper from '../components/NumberStepper.svelte';
	import LoadPicture from '../load-picture/LoadPicture.svelte';
	import { FOCUS, type OnePageWorkout } from '../one-page.svelte.ts';

	let { workout }: { workout: OnePageWorkout } = $props();

	let set = $derived(workout.currentSet);

	let pane: HTMLElement;

	// Before the page is redrawn, while Done and the steppers are still there to have the focus.
	$effect.pre(() => {
		if (set) return;
		const focused = document.activeElement;
		if (pane?.contains(focused)) workout.moveFocusToCurrentSetHeading();
	});

	/** The pane's numbers change only with the buttons. A row is where to type. */
	function stopTyping(steppers: HTMLElement) {
		for (const field of steppers.querySelectorAll('input')) {
			field.readOnly = true;
			field.tabIndex = -1;
		}
	}
</script>

<section class="current-set" aria-label="Current set" bind:this={pane}>
	<div class="heading">
		<!-- Read out when the set changes, because the focus stays on Done. -->
		<div aria-live="polite" aria-atomic="true">
			{#if set}
				<p class="place">{set.typeAndPlace}</p>
				<h2 class="type-current-exercise">{set.exerciseName}</h2>
			{:else}
				<h2 class="type-current-exercise" tabindex="-1" data-focus={FOCUS.currentSetHeading}>
					{workout.progress}
				</h2>
			{/if}
		</div>
		{#if set}
			<p class="reason">{set.targetReason}</p>
		{/if}
	</div>
	{#if set}
		<div class="picture">
			{#if set.load}
				<LoadPicture {...set.load} unit={workout.unit} size="large" />
			{/if}
		</div>
		<p class="last">{set.lastResult ? `Last ${set.lastResult}` : 'No last result'}</p>
		{#if set.note}
			<p class="note"><Icon name="pin" size={18} /><span>{set.note}</span></p>
		{/if}
		<!-- The row's own alert reads it out, so this one only shows it. -->
		{#if set.problem}
			<p class="problem"><Icon name="warning" size={18} />{set.problem}</p>
		{/if}
		<div class="steppers" style={namedStyle({ size: 'large' })} {@attach stopTyping}>
			<NumberStepper
				label="Weight"
				{...set.weightStepper}
				unit={workout.unit}
				spokenUnit={workout.unit}
				downLabel="Less weight"
				upLabel="More weight"
				allowDecimals
				onChange={(weight) => workout.setWeight(set.id, weight)}
			/>
			<NumberStepper
				label="Reps"
				{...set.repsStepper}
				spokenUnit="reps"
				downLabel="Fewer reps"
				upLabel="More reps"
				onChange={(reps) => workout.setReps(set.id, reps)}
			/>
		</div>
		<Button
			variant={workout.isPanelWithMainButtonOpen ? 'outlined' : 'filled'}
			size="large"
			class="done"
			onclick={() => workout.tickCurrentSet()}
		>
			Done
		</Button>
	{/if}
</section>

<style>
	.current-set {
		display: flex;
		flex: 1 0 auto;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
		padding: var(--space-3) var(--space-5)
			calc(var(--space-3) + var(--safe-bottom) + var(--room-message));
		background: var(--color-hero);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	p {
		margin: 0;
	}

	.place,
	.reason,
	.last {
		color: var(--color-quiet);
	}

	.place {
		font-weight: 600;
	}

	/* Takes the room that's free, with the picture in the middle of it. */
	.picture {
		display: flex;
		flex: 1 0 auto;
		flex-direction: column;
		justify-content: center;
		padding: var(--space-1) 0;
	}

	/* The bar runs off the pane's edge. */
	.picture :global(.load-picture) {
		margin: 0 calc(-1 * var(--space-5));
	}

	/* A barbell starts at the edge, and so do its words. The other pictures sit in the middle. */
	.picture :global(.load-picture p) {
		padding: 0 var(--space-5);
	}

	.picture :global(.load-picture:not(:has(.barbell))) {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
	}

	.note {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-input-small);
		background: var(--color-note);
		color: var(--color-onnote);
		font-weight: 600;
	}

	/* A note keeps the line breaks it was written with. */
	.note span {
		min-width: 0;
		white-space: pre-line;
	}

	.problem {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		color: var(--color-danger);
		font-size: var(--text-label);
		font-weight: 600;
	}

	.steppers {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	/* `namedStyle` gives the colours for a card, and these sit on the pane's own. */
	.steppers :global(.number) {
		--part-strip: var(--color-tile);
		--part-quiet: var(--color-quiet);
	}

	/* The number isn't typed into here, so nothing about it says that it can be. */
	.steppers :global(.middle) {
		cursor: default;
	}

	.steppers :global(.middle:focus-within) {
		outline: 0;
	}

	.current-set > :global(.done) {
		flex: none;
		width: 100%;
		min-height: 3.75rem;
	}
</style>
