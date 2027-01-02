<!--
	Undo, swap, equipment, finish and cancel. They're drawn outside the setup's components, so no setup can
	remove them.
-->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ExercisePicker, { toLabel } from '#lib/ui/ExercisePicker.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import { describeSetsToDelete, type ActiveWorkout } from './active-workout.svelte.ts';

	let { workout }: { workout: ActiveWorkout } = $props();

	let isSwapping = $state(false);
	let isPickingEquipment = $state(false);
	let isFinishPanelOpen = $state(false);
	/** Whether the panel that Finish opens has moved on to asking about cancelling. */
	let isAskingToCancel = $state(false);

	let finishDetail = $derived.by(() => {
		const left = workout.setsLeft === 1 ? '1 set left.' : `${workout.setsLeft} sets left.`;
		if (workout.loggedSetCount === 0) return `${left} You haven't logged any.`;
		return `${left} The sets you've logged will be kept.`;
	});

	function askToFinish() {
		isAskingToCancel = false;
		workout.completeProblem = null;
		isFinishPanelOpen = true;
	}

	function askToCancel() {
		workout.cancelProblem = null;
		isAskingToCancel = true;
	}

	/** The button that was pressed has gone, so the focus moves to the safe choice. */
	const takeFocus = (button: Element) => (button as HTMLElement).focus();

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
		variant="soft"
		aria-label="Undo last set"
		aria-disabled={workout.loggedSetCount === 0}
		onclick={() => workout.undoLastSet()}
	>
		Undo
	</Button>
	<Button variant="soft" aria-label="Swap exercise" onclick={() => (isSwapping = true)}>
		Swap
	</Button>
	<Button variant="soft" onclick={() => (isPickingEquipment = true)}>
		<span class="equipment">Equipment: {workout.equipmentName ?? 'none'}</span>
	</Button>
	<!-- Always asks, because a workout with no sets left has already ended. -->
	<Button variant="outlined" aria-label="Finish workout" onclick={askToFinish}>Finish</Button>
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

<Panel
	bind:open={isFinishPanelOpen}
	title={isAskingToCancel ? 'Cancel this workout?' : 'Finish this workout?'}
	detail={isAskingToCancel ? undefined : finishDetail}
>
	{#if isAskingToCancel}
		<WarningBox title={describeSetsToDelete(workout.loggedSetCount)} role="alert" />
		<!-- Always here, because screen readers only announce changes to an alert they know. -->
		<div class="problem" role="alert">
			{#if workout.cancelProblem}<WarningBox title={workout.cancelProblem} />{/if}
		</div>
		<Button variant="delete" size="large" onclick={() => workout.cancel()}>Cancel workout</Button>
		<Button
			variant="outlined"
			size="large"
			{@attach takeFocus}
			onclick={() => (isFinishPanelOpen = false)}
		>
			Keep workout
		</Button>
	{:else}
		{#if workout.whyCannotComplete}
			<WarningBox title={workout.whyCannotComplete} />
		{/if}
		<!-- Always here, because screen readers only announce changes to an alert they know. -->
		<div class="problem" role="alert">
			{#if workout.completeProblem}<WarningBox title={workout.completeProblem} />{/if}
		</div>
		<Button
			size="large"
			disabled={workout.whyCannotComplete !== null}
			onclick={() => workout.completeSets()}
		>
			Complete sets
		</Button>
		<Button variant="outlined" size="large" onclick={() => workout.finishEarly()}>
			Discard sets
		</Button>
		<Button variant="delete" size="large" onclick={askToCancel}>Cancel workout</Button>
		<Button variant="outlined" size="large" onclick={() => (isFinishPanelOpen = false)}>
			Keep going
		</Button>
	{/if}
</Panel>

<style>
	p {
		margin: 0;
	}

	/* Leaves no gap in the panel, and stays where screen readers can find it. */
	.problem:empty {
		position: absolute;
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
