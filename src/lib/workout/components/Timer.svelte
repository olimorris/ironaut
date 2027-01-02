<!--
	A rest or rest-pause countdown. It keeps no time of its own: the caller holds when it started, so
	it's still right after the phone locks, the app goes to the background or the screen is redrawn.
-->
<script lang="ts">
	import { countdownStartedAt, formatCountdown, secondsLeft } from './countdown.ts';
	import type { TimerKind, WorkoutComponentProps } from './types.ts';

	const LABELS: Record<TimerKind, string> = { rest: 'Rest', 'rest-pause': 'Rest-pause' };
	/** For a setup that gives no length. */
	const DEFAULT_SECONDS: Record<TimerKind, number> = { rest: 120, 'rest-pause': 15 };

	let { options, values, changes }: WorkoutComponentProps<'timer'> = $props();

	let kind = $derived(options.kind ?? 'rest');
	let lengthSeconds = $derived(options.seconds ?? DEFAULT_SECONDS[kind]);
	let startedAt = $derived(
		countdownStartedAt({
			startPressedAt: values.timerStartPressedAt[kind],
			lastSetSavedAt: values.lastSetSavedAt,
			autoStart: options.autoStart ?? false
		})
	);

	let now = $state(Date.now());
	const readClock = () => (now = Date.now());

	let left = $derived(
		startedAt === null ? lengthSeconds : secondsLeft(startedAt, lengthSeconds, now)
	);

	$effect(() => {
		if (startedAt === null) return;
		readClock();
		const ticking = setInterval(readClock, 250);
		return () => clearInterval(ticking);
	});
</script>

<!-- Catches up at once on coming back, without waiting for the next tick. -->
<svelte:document onvisibilitychange={readClock} />
<svelte:window onpageshow={readClock} />

<div class="panel timer">
	<div>
		<p class="panel-label">{LABELS[kind]}</p>
		<p class="time" role="timer">{formatCountdown(left)}</p>
		<p class="panel-label" role="status">{left === 0 ? `${LABELS[kind]} over` : ''}</p>
	</div>
	<button type="button" onclick={() => changes.onTimerStart(kind, Date.now())}>
		{startedAt === null ? 'Start' : 'Restart'}
	</button>
</div>

<style>
	.timer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.time {
		margin: 0;
		font-family: var(--font-title);
		font-size: var(--part-number);
		font-stretch: 116%;
		font-variant-numeric: tabular-nums;
		font-weight: 800;
		line-height: 1.2;
	}

	button {
		min-width: 7rem;
		min-height: var(--part-control);
		padding: var(--space-1) var(--space-4);
		border: 0;
		border-radius: var(--radius-button);
		background: var(--part-strip);
		color: var(--part-icon);
		font-weight: 700;
		touch-action: manipulation;
	}
</style>
