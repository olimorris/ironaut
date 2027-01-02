<!--
	A picture of a workout screen, drawn by the screen's own components with example values. It does
	nothing: `inert` takes its controls away from the pointer and the keyboard, and `aria-hidden`
	hides it from screen readers.
-->
<script lang="ts">
	import { toKg, type WeightUnit } from '#lib/weight.ts';
	import { fillMessage } from '#lib/voice/index.ts';
	import {
		startingReps,
		WorkoutScreen,
		type WorkoutChanges,
		type WorkoutValues
	} from '#lib/workout/components/index.ts';
	import type { ScreenSetup } from './preview.ts';

	let { screen, unit }: { screen: ScreenSetup; unit: WeightUnit } = $props();

	const EXERCISE = 'Barbell Bench Press';
	const AIM_REPS = 8;
	/** Round numbers in each unit, so that neither shows a converted weight. */
	const WEIGHTS = {
		kg: { target: 80, down: 77.5, up: 82.5, warmups: [40, 60], plates: [25, 5] },
		lb: { target: 175, down: 170, up: 180, warmups: [90, 130], plates: [45, 10, 10] }
	};

	let values: WorkoutValues = $derived.by(() => {
		const { target, down, up, warmups, plates } = WEIGHTS[unit];
		const sets = [AIM_REPS, AIM_REPS - 1, AIM_REPS - 2].map((reps) => ({ weight: down, reps }));
		const message = { weightKg: toKg(target, unit), aimReps: AIM_REPS, exercise: EXERCISE };
		return {
			exercise: EXERCISE,
			unit,
			targetWeight: target,
			aimReps: AIM_REPS,
			weight: target,
			load: {
				equipment: 'barbell',
				weightKg: toKg(target, unit),
				platesPerSide: { platesPerSideKg: plates.map((plate) => toKg(plate, unit)) }
			},
			nextWeightDown: down,
			nextWeightUp: up,
			reps: startingReps(screen.workout, AIM_REPS),
			partials: 0,
			restPauseReps: 0,
			previousSessions: [
				{ date: '2026-01-19', sets },
				{ date: '2026-01-12', sets },
				{ date: '2026-01-05', sets }
			],
			warmupSets: [
				{ weight: warmups[0], reps: 8 },
				{ weight: warmups[1], reps: 4 }
			],
			cueMessage: screen.cueMessage ? fillMessage(screen.cueMessage, message, unit) : null,
			nextExercise: 'Lat Pulldown',
			lastSetSavedAt: null,
			timerStartPressedAt: {}
		};
	});

	const ignore = () => {};
	const changes: WorkoutChanges = {
		onWeightChange: ignore,
		onRepsChange: ignore,
		onPartialsChange: ignore,
		onRestPauseRepsChange: ignore,
		onTimerStart: ignore,
		onDone: ignore
	};
</script>

<div class="picture" inert aria-hidden="true">
	<WorkoutScreen workout={screen.workout} {values} {changes} />
</div>

<style>
	.picture {
		/* The sections run to the frame's edges, as they do to a phone's. */
		--section-bleed: var(--space-2);
		--radius-section: 0px;
		overflow: clip;
		padding: var(--space-2) var(--section-bleed);
		border: 1px solid var(--color-line);
		border-radius: var(--radius-card);
		background: var(--color-bg);
	}

	/* On the real screen the bottom part stays in view. In a picture it stays at the foot. */
	.picture :global(.workout-screen .bottom) {
		position: static;
		margin: 0;
		padding: 0;
	}
</style>
