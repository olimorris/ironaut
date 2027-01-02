<!-- The panels over the one-page screen: a set's type and numbers, the options of an exercise or the workout, and finishing or cancelling. -->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ExercisePicker, { toLabel } from '#lib/ui/ExercisePicker.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import { describeSetsToDelete } from '../active-workout.svelte.ts';
	import { SET_TYPES, type OnePageWorkout } from '../one-page.svelte.ts';
	import SetNumbers from './SetNumbers.svelte';

	let { workout }: { workout: OnePageWorkout } = $props();

	let panel = $derived(workout.panel);
	let row = $derived(workout.panelRow);
	let exercise = $derived(workout.panelBlock);

	let title = $derived.by(() => {
		if (panel.kind === 'set' || panel.kind === 'numbers') return row?.name ?? 'Set';
		if (panel.kind === 'exercise') return exercise?.name ?? 'Exercise';
		if (panel.kind === 'equipment') return 'Equipment';
		if (panel.kind === 'swap') return 'Swap exercise';
		if (panel.kind === 'add') return 'Add exercise';
		if (panel.kind === 'options') return 'Workout options';
		if (panel.kind === 'cancel') return 'Cancel this workout?';
		return 'Finish this workout?';
	});

	let detail = $derived.by(() => {
		if (panel.kind === 'numbers') {
			return row?.lastResult ? `Last ${row.lastResult}` : 'No last result';
		}
		if (panel.kind === 'equipment') return `For ${exercise?.name}.`;
		if (panel.kind !== 'finish') return undefined;
		const count = workout.untickedCount;
		const left = count === 1 ? "1 set isn't ticked." : `${count} sets aren't ticked.`;
		return `${left} Only ticked sets are kept in your history.`;
	});

	let removalWarning = $derived(
		workout.doneToBeRemoved === 1
			? 'This takes 1 done set out of your history.'
			: `This takes ${workout.doneToBeRemoved} done sets out of your history.`
	);

	/** The button that was pressed has gone, so the focus moves to the safe choice. */
	const takeFocus = (button: Element) => (button as HTMLElement).focus();
</script>

{#snippet removal(what: string)}
	{#if workout.isConfirmingRemoval}
		<WarningBox title={removalWarning} role="alert" />
		<Button variant="delete" size="large" onclick={() => workout.remove()}>Remove {what}</Button>
		<Button
			variant="outlined"
			size="large"
			{@attach takeFocus}
			onclick={() => workout.closePanel()}
		>
			Keep it
		</Button>
	{:else}
		<Button variant="delete" size="large" onclick={() => workout.remove()}>Remove {what}</Button>
	{/if}
{/snippet}

{#snippet askToCancel()}
	<Button variant="delete" size="large" onclick={() => workout.showPanel({ kind: 'cancel' })}>
		Cancel workout
	</Button>
{/snippet}

<Panel
	bind:open={() => workout.isPanelOpen, (isOpen) => isOpen || workout.closePanel()}
	{title}
	{detail}
>
	{#if panel.kind === 'set' && row}
		{#if workout.isConfirmingRemoval}
			{@render removal('set')}
		{:else}
			{#if row.isDone}
				<p>Take the tick back to change this set.</p>
			{:else}
				<Card as="ul" rows>
					{#each SET_TYPES as option (option.type)}
						<li>
							<ListRow title={option.name} onclick={() => workout.chooseType(option.type)}>
								{#snippet end()}
									{#if option.type === row.type}
										<Icon name="check" size={20} />
										<span class="visually-hidden">In use</span>
									{/if}
								{/snippet}
							</ListRow>
						</li>
					{/each}
				</Card>
			{/if}
			{@render removal('set')}
		{/if}
	{:else if panel.kind === 'numbers' && row}
		<SetNumbers {workout} {row} />
	{:else if panel.kind === 'exercise' && exercise}
		{#if !workout.isConfirmingRemoval}
			<Button
				variant="outlined"
				size="large"
				onclick={() => workout.showPanel({ kind: 'equipment', key: panel.key })}
			>
				Equipment: {exercise.equipmentName}
			</Button>
			<Button
				variant="outlined"
				size="large"
				onclick={() => workout.showPanel({ kind: 'swap', key: panel.key })}
			>
				Swap exercise
			</Button>
			{#each workout.panelMoves as move (move.step)}
				<Button variant="outlined" size="large" onclick={() => workout.move(move.step)}>
					{move.label}
				</Button>
			{/each}
		{/if}
		{@render removal('exercise')}
	{:else if panel.kind === 'equipment'}
		{#if workout.equipmentChoices.length > 0}
			<Card as="ul" rows>
				{#each workout.equipmentChoices as piece (piece.id)}
					<li>
						<ListRow
							title={piece.name}
							detail={toLabel(piece.type)}
							onclick={() => workout.useEquipment(piece.id)}
						>
							{#snippet end()}
								{#if piece.isInUse}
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
	{:else if panel.kind === 'swap'}
		<ExercisePicker
			exercises={workout.exercisesToPick}
			onpick={(picked) => workout.swapExercise(picked.id)}
		/>
	{:else if panel.kind === 'options'}
		<Button variant="outlined" size="large" onclick={() => workout.showPanel({ kind: 'add' })}>
			Add exercise
		</Button>
		{@render askToCancel()}
	{:else if panel.kind === 'add'}
		<ExercisePicker
			exercises={workout.exercisesToPick}
			onpick={(picked) => workout.addExercise(picked.id)}
		/>
	{:else if panel.kind === 'finish'}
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
		<Button variant="outlined" size="large" onclick={() => workout.finishAnyway()}>
			Discard sets
		</Button>
		<Button variant="outlined" size="large" onclick={() => workout.closePanel()}>Keep going</Button>
		<div class="set-apart">
			{@render askToCancel()}
		</div>
	{:else if panel.kind === 'cancel'}
		<WarningBox title={describeSetsToDelete(workout.doneSetCount)} role="alert" />
		<!-- Always here, because screen readers only announce changes to an alert they know. -->
		<div class="problem" role="alert">
			{#if workout.cancelProblem}<WarningBox title={workout.cancelProblem} />{/if}
		</div>
		<Button variant="delete" size="large" onclick={() => workout.cancelWorkout()}>
			Cancel workout
		</Button>
		<Button
			variant="outlined"
			size="large"
			{@attach takeFocus}
			onclick={() => workout.closePanel()}
		>
			Keep workout
		</Button>
	{/if}
</Panel>

<style>
	p {
		margin: 0;
	}

	/* Cancelling deletes the workout, so it's kept away from the other choices. */
	.set-apart {
		display: flex;
		flex-direction: column;
		margin-top: var(--space-2);
		padding-top: var(--space-5);
		border-top: 1px solid var(--color-line);
	}

	/* Leaves no gap in the panel, and stays where screen readers can find it. */
	.problem:empty {
		position: absolute;
	}
</style>
