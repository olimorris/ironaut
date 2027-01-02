<!--
	Rest and Finish, which take the navigation's place during a workout. The frame hides the navigation
	while an element with the class `workout-bar` is on the page.
-->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import type { OnePageWorkout } from '../one-page.svelte.ts';
	import RestTimer from './RestTimer.svelte';

	let { workout }: { workout: OnePageWorkout } = $props();
</script>

<!-- Nothing that removes is in here, so nothing like that is ever beside Finish. -->
<div class="workout-bar">
	<div class="controls">
		<RestTimer {workout} />
		<Button
			variant={workout.isEverySetDone ? 'filled' : 'outlined'}
			size="large"
			class="finish"
			aria-label="Finish workout"
			onclick={() => workout.finish()}
		>
			<span class="icon"><Icon name="finish" /></span>
			<span class="words">Finish</span>
		</Button>
	</div>
</div>

<style>
	/* A phone, a folding phone upright and a narrow desktop: along the bottom. */
	.workout-bar {
		position: fixed;
		right: var(--room-right);
		bottom: 0;
		left: var(--room-left);
		display: flex;
		align-items: center;
		gap: var(--space-2);
		height: calc(var(--height-workout-bar) + var(--safe-bottom));
		padding: var(--space-2) var(--space-3) calc(var(--space-2) + var(--safe-bottom));
		border-top: 1px solid var(--color-line);
		background: var(--color-card);
	}

	/* Only the side strip needs this as a box of its own. */
	.controls {
		display: contents;
	}

	.controls > :global(.finish.filled) {
		box-shadow: 0 0 0 1.5px var(--color-actionedge);
	}

	.icon {
		display: none;
	}

	/* A folding phone closed, open on its side or in Split View: in the side strip. */
	:global(:root:is([data-layout='column'], [data-layout='split'])) .workout-bar {
		top: 0;
		right: 0;
		left: auto;
		flex-direction: column;
		width: var(--room-right);
		height: auto;
		padding: var(--strip-top) 0 max(2.625rem, calc(var(--safe-bottom) + var(--space-2)));
		border-top: 0;
		border-left: 1px solid var(--color-line);
	}

	/*
	 * With the keyboard up there may not be room for every control, so they scroll below the clock and
	 * camera.
	 */
	:global(:root:is([data-layout='column'], [data-layout='split'])) .controls {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-3);
		min-height: 0;
		margin-top: auto;
		/* Room for the focus outline, which scrolling would otherwise cut off. */
		padding: 5px;
		overflow-y: auto;
	}

	:global(:root[data-side='left']) .workout-bar {
		right: auto;
		left: 0;
		width: var(--room-left);
		border-right: 1px solid var(--color-line);
		border-left: 0;
	}

	:global(:root:is([data-layout='column'], [data-layout='split'])) .controls > :global(.finish) {
		flex: none;
		width: 4.25rem;
		height: 4.25rem;
		padding: 0;
	}

	:global(:root:is([data-layout='column'], [data-layout='split'])) .icon {
		display: flex;
	}

	/* The button's label still names it. */
	:global(:root:is([data-layout='column'], [data-layout='split'])) .words {
		display: none;
	}

	/* A desktop too narrow for two columns: along the bottom, as on a phone. */
	@media (min-width: 768px) and (max-width: 999.98px) {
		:global(:root:not([data-layout='split']):has(.workout-bar)) {
			--room-bottom: calc(var(--height-workout-bar) + var(--safe-bottom));
		}
	}

	/* A wide desktop: at the right of the list's header, which it's inside. */
	@media (min-width: 1000px) {
		:global(:where(:root:not([data-layout='split']))) .workout-bar {
			position: static;
			flex: none;
			height: auto;
			margin-left: auto;
			padding: 0;
			border: 0;
			background: transparent;
		}
	}
</style>
