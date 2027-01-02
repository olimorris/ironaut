<!--
	The set to do next, beside the list on a wide screen. Its row in the list shows the same set. With no
	set to do, it shows the best sets done and buttons to add more. It only draws what `OnePageWorkout`
	gives it, and `OnePageScreen` decides which layouts show it.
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
	let nothingToDo = $derived(workout.nothingToDo);
	let lastExercise = $derived(nothingToDo?.lastExercise);

	let pane: HTMLElement;
	/** The buttons shown while there's no set to do. */
	let foot = $state.raw<HTMLElement | null>(null);

	// Before the page is redrawn, while what's about to go is still there to have the focus.
	$effect.pre(() => {
		// With a set to do, the buttons at the foot go. Without one, Done and the steppers do.
		const going = set ? foot : pane;
		if (going?.contains(document.activeElement)) workout.moveFocusToCurrentSetHeading();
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
			{/if}
			<!-- The same element with or without a set, so that it can keep the focus. -->
			<h2 class="type-current-exercise" tabindex="-1" data-focus={FOCUS.currentSetHeading}>
				{set ? set.exerciseName : nothingToDo?.heading}
			</h2>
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
	{:else if nothingToDo}
		{#if nothingToDo.bestSets.length > 0}
			<ul class="best-sets">
				{#each nothingToDo.bestSets as best (best.key)}
					<li>
						<span class="name">{best.name}</span>
						<span class="result type-table-number">{best.result}</span>
					</li>
				{/each}
			</ul>
		{/if}
		<div class="foot" bind:this={foot}>
			{#if lastExercise}
				<Button variant="soft" size="large" onclick={() => workout.addSet(lastExercise.key)}>
					Add set to {lastExercise.name}
				</Button>
			{/if}
			<Button
				variant="soft"
				size="large"
				onclick={() => workout.showPanel({ kind: 'add', fromPane: true })}
			>
				Add exercise
			</Button>
		</div>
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

	.best-sets {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.best-sets li {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-3);
		padding: var(--space-2) 0;
		border-top: 1px solid var(--color-slab);
	}

	.name {
		min-width: 0;
	}

	.result {
		flex: none;
	}

	.foot {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin-top: auto;
		padding-top: var(--space-2);
	}

	/* `soft` is made for a card, and hardly shows on the pane's colour. */
	.foot > :global(.button) {
		background: var(--color-tile);
		color: var(--color-text);
	}

	/*
	 * Beside the list, the pane scrolls by itself, and the buttons stay at its foot over a long list.
	 * They take over the pane's bottom padding, or the list would show through it.
	 */
	:global(:root[data-layout='split']) .current-set:has(.foot) {
		padding-bottom: 0;
	}

	:global(:root[data-layout='split']) .foot {
		position: sticky;
		bottom: 0;
		margin: auto calc(-1 * var(--space-5)) 0;
		padding: var(--space-2) var(--space-5)
			calc(var(--space-3) + var(--safe-bottom) + var(--room-message));
		background: var(--color-hero);
	}

	@media (min-width: 1000px) {
		:global(:root:not([data-layout='split'])) .current-set:has(.foot) {
			padding-bottom: 0;
		}

		:global(:root:not([data-layout='split'])) .foot {
			position: sticky;
			bottom: 0;
			margin: auto calc(-1 * var(--space-5)) 0;
			padding: var(--space-2) var(--space-5)
				calc(var(--space-3) + var(--safe-bottom) + var(--room-message));
			background: var(--color-hero);
		}
	}

	.current-set > :global(.done) {
		flex: none;
		width: 100%;
		min-height: 3.75rem;
	}
</style>
