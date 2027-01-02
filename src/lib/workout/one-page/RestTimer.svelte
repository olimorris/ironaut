<!-- The rest control, and what changes a running rest. It only draws what `OnePageWorkout` gives it. -->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import { FOCUS, type OnePageWorkout } from '../one-page.svelte.ts';

	let { workout }: { workout: OnePageWorkout } = $props();

	const uid = $props.id();

	let control = $derived(workout.restControl);
	let isResting = $derived(control.state === 'resting');

	const NAMES = { resting: 'Skip rest', over: 'Dismiss rest over', idle: 'Start rest' };
	const HINTS = { resting: 'Tap to skip', over: null, idle: 'Start rest' };

	let rest: HTMLElement;

	// Before the page is redrawn, while the buttons are still there to have the focus.
	$effect.pre(() => {
		if (isResting) return;
		const focused = document.activeElement;
		if (rest?.contains(focused) && focused?.matches('.step')) workout.moveFocusToRestControl();
	});
</script>

<div class="rest" bind:this={rest}>
	{#if isResting}
		<Button
			variant="soft"
			class="step"
			aria-label="15 seconds less"
			onclick={() => workout.shortenRest()}
		>
			−15
		</Button>
	{/if}
	<!-- The time describes the button, and isn't in its name, which would be read out as it changes. -->
	<button
		type="button"
		class={['control', control.state]}
		aria-label={NAMES[control.state]}
		aria-describedby={control.time ? `${uid}-time` : undefined}
		data-focus={FOCUS.restControl}
		onclick={() => workout.pressRestControl()}
	>
		{#if control.time}
			<span id="{uid}-time" class="type-table-number" role={isResting ? 'timer' : undefined}>
				{control.time}
			</span>
		{:else}
			<span class="type-table-number">Rest over</span>
		{/if}
		{#if HINTS[control.state]}
			<span class="hint">{HINTS[control.state]}</span>
		{/if}
	</button>
	{#if isResting}
		<Button
			variant="soft"
			class="step"
			aria-label="15 seconds more"
			onclick={() => workout.lengthenRest()}
		>
			+15
		</Button>
	{/if}
	<!-- Always here, because screen readers only announce changes to a region they know about. -->
	<p class="visually-hidden" role="status">{control.state === 'over' ? 'Rest over' : ''}</p>
</div>

<style>
	.rest {
		display: flex;
		flex: 1;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
	}

	.rest > :global(.step) {
		flex: none;
		padding: 0 var(--space-2);
	}

	.control {
		display: flex;
		flex: 1;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		/* Keeps the words under the time from being drawn over its foot. */
		gap: var(--space-1);
		min-width: var(--tap);
		min-height: var(--height-button);
		padding: 0 var(--space-2);
		border: 1.5px solid var(--color-field);
		border-radius: var(--radius-round);
		background: transparent;
		color: var(--color-text);
		line-height: 1.1;
		text-align: center;
	}

	.resting,
	.over {
		border-color: transparent;
		background: var(--color-tint);
		color: var(--color-main);
	}

	.hint {
		font-size: var(--text-tiny);
		font-weight: 600;
		line-height: 1.1;
	}

	p {
		margin: 0;
	}

	/* In the side strip, from the top: more, the control, less. */
	:global(:root:is([data-layout='column'], [data-layout='split'])) .rest {
		flex: none;
		flex-direction: column-reverse;
		gap: var(--space-3);
		margin-top: auto;
	}

	:global(:root:is([data-layout='column'], [data-layout='split'])) .control {
		flex: none;
		width: 4.25rem;
		height: 4.25rem;
		padding: 0 var(--space-1);
	}

	@media (min-width: 768px) {
		:global(:where(:root:not([data-layout='split']))) .control {
			min-width: 8rem;
		}
	}
</style>
