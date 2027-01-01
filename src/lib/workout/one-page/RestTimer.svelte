<!-- The rest that's running, or that's over. It only draws what `OnePageWorkout` gives it. -->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import { FOCUS, type OnePageWorkout } from '../one-page.svelte.ts';

	let { workout }: { workout: OnePageWorkout } = $props();

	let isRunning = $derived(workout.restTimeLeft !== null);

	$effect(() => {
		if (!isRunning) return;
		workout.readClock();
		const ticking = setInterval(() => workout.readClock(), 250);
		return () => clearInterval(ticking);
	});

	let runningRest = $state<HTMLElement>();

	// Before the page is redrawn, while the buttons are still there to have the focus.
	$effect.pre(() => {
		if (workout.isRestOver && runningRest?.contains(document.activeElement)) {
			workout.moveFocusFromRestButtons();
		}
	});
</script>

<!-- Catches up at once on coming back, without waiting for the next tick. -->
<svelte:document onvisibilitychange={() => workout.readClock()} />
<svelte:window onpageshow={() => workout.readClock()} />

{#if isRunning}
	<div class="rest" bind:this={runningRest}>
		<!-- A timer isn't read out as it changes. -->
		<p class="time" role="timer" aria-label="Rest">{workout.restTimeLeft}</p>
		<Button variant="soft" aria-label="15 seconds less" onclick={() => workout.shortenRest()}>
			−15 s
		</Button>
		<Button variant="soft" aria-label="15 seconds more" onclick={() => workout.lengthenRest()}>
			+15 s
		</Button>
		<Button
			variant="outlined"
			aria-label="Skip rest"
			data-focus={FOCUS.skipRest}
			onclick={() => workout.endRest()}
		>
			Skip
		</Button>
	</div>
{/if}
<div class={['rest', { empty: !workout.isRestOver }]}>
	<!-- Always here, because screen readers only announce changes to a region they know about. -->
	<p class="time" role="status">{workout.isRestOver ? 'Rest over' : ''}</p>
	{#if workout.isRestOver}
		<Button variant="outlined" aria-label="Dismiss rest over" onclick={() => workout.endRest()}>
			Dismiss
		</Button>
	{/if}
</div>

<style>
	.rest {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}

	/* Takes no room, and stays where screen readers can find it. */
	.empty {
		position: absolute;
	}

	.time {
		flex: 1;
		min-width: 0;
		margin: 0;
		font-size: var(--text-section);
		font-variant-numeric: tabular-nums;
		font-weight: 700;
	}
</style>
