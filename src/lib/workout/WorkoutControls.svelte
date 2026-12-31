<!--
	Undo, swap, equipment and finish. They're drawn outside the setup's components, so no setup can
	remove them.
-->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ExercisePicker, { toLabel } from '#lib/ui/ExercisePicker.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import type { ActiveWorkout } from './active-workout.svelte.ts';

	let { workout }: { workout: ActiveWorkout } = $props();

	let isSwapping = $state(false);
	let isPickingEquipment = $state(false);
	let isAskingToFinish = $state(false);

	let finishDetail = $derived.by(() => {
		const left = workout.setsLeft === 1 ? '1 set left.' : `${workout.setsLeft} sets left.`;
		if (workout.loggedSetCount === 0) return `${left} You haven't logged any.`;
		return `${left} The sets you've logged will be kept.`;
	});

	function swapTo(exerciseId: string) {
		isSwapping = false;
		workout.swapExercise(exerciseId);
	}

	function useEquipment(equipmentId: string) {
		isPickingEquipment = false;
		workout.useEquipment(equipmentId);
	}
</script>

<div class="controls" role="group" aria-label="Workout controls">
	<!-- `aria-disabled`, because `disabled` would drop the focus of someone using a keyboard. -->
	<Button
		variant="outlined"
		aria-label="Undo last set"
		aria-disabled={workout.loggedSetCount === 0}
		onclick={() => workout.undoLastSet()}
	>
		Undo
	</Button>
	<Button variant="outlined" aria-label="Swap exercise" onclick={() => (isSwapping = true)}>
		Swap
	</Button>
	<!-- Always asks, because a workout with no sets left has already ended. -->
	<Button variant="outlined" aria-label="Finish workout" onclick={() => (isAskingToFinish = true)}>
		Finish
	</Button>
	<Button variant="soft" onclick={() => (isPickingEquipment = true)}>
		<span class="equipment">Equipment: {workout.equipmentName ?? 'none'}</span>
	</Button>
</div>

<Panel bind:open={isSwapping} title="Swap exercise" detail="For this workout only.">
	<ExercisePicker
		exercises={workout.exercisesToSwapTo}
		onpick={(exercise) => swapTo(exercise.id)}
	/>
</Panel>

<Panel bind:open={isPickingEquipment} title="Equipment" detail="For {workout.exerciseName}.">
	{#if workout.equipmentChoices.length > 0}
		<Card as="ul" rows>
			{#each workout.equipmentChoices as piece (piece.id)}
				<li>
					<ListRow
						title={piece.name}
						detail={toLabel(piece.type)}
						onclick={() => useEquipment(piece.id)}
					>
						{#snippet end()}
							{#if piece.id === workout.equipmentId}
								<Icon name="check" size={20} />
								<span class="visually-hidden">In use</span>
							{/if}
						{/snippet}
					</ListRow>
				</li>
			{/each}
		</Card>
	{:else}
		<p>You have no equipment. Add some in Settings.</p>
	{/if}
</Panel>

<Panel bind:open={isAskingToFinish} title="Finish this workout?" detail={finishDetail}>
	<Button size="large" onclick={() => workout.finishEarly()}>Finish workout</Button>
	<Button variant="outlined" size="large" onclick={() => (isAskingToFinish = false)}>
		Keep going
	</Button>
</Panel>

<style>
	p {
		margin: 0;
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.controls :global([aria-disabled='true']) {
		color: var(--color-quiet);
		cursor: default;
	}

	.equipment {
		min-width: 0;
		overflow-wrap: anywhere;
	}
</style>
