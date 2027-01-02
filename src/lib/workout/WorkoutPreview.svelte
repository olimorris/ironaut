<!-- What a workout holds, with the button that starts it. -->
<script lang="ts" module>
	export interface PreviewEdit {
		/** Added to `/workouts/edit` to open the editor. */
		query: string;
		isOffline: boolean;
		hasWaitingProposal: boolean;
		/** Why the workout can't be removed, or null if it can. */
		whyKept: string | null;
		/** Returns why the workout wasn't removed, or null once it has been. */
		remove: () => Promise<string | null>;
	}
</script>

<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import { toLabel } from '#lib/ui/ExercisePicker.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import { formatConverted, type WeightUnit } from '#lib/weight.ts';
	import RestDayWarning from './RestDayWarning.svelte';
	import type { TodayView } from './today.ts';
	import { describeRestTime, labelSuperset, type ExercisePreview } from './workouts.ts';

	interface Props {
		open: boolean;
		/** The workout's name. */
		title: string;
		lastDone: string;
		exercises: readonly ExercisePreview[];
		unit: WeightUnit;
		shortRest: TodayView['shortRest'];
		/** While a workout is in progress, no other can be started. */
		isInProgress: boolean;
		problem: string | null;
		onstart: () => void;
		onclose: () => void;
		/** Left out where the workout can't be edited. */
		edit?: PreviewEdit;
	}

	let {
		open = $bindable(),
		title,
		lastDone,
		exercises,
		unit,
		shortRest,
		isInProgress,
		problem,
		onstart,
		onclose,
		edit
	}: Props = $props();

	let isConfirming = $state(false);
	let isRemoving = $state(false);
	let removeProblem = $state<string | null>(null);

	async function remove() {
		if (!edit) return;
		isRemoving = true;
		removeProblem = await edit.remove();
		isRemoving = false;
		if (removeProblem === null) open = false;
	}

	function closed() {
		isConfirming = false;
		removeProblem = null;
		onclose();
	}

	/** The button that was pressed has gone, so the focus moves to the safe choice. */
	const takeFocus = (button: Element) => (button as HTMLElement).focus();

	function describeSets({ sets, repRange: [min, max] }: ExercisePreview): string {
		const reps = min === max ? `${min}` : `${min} to ${max}`;
		return `${sets} ${sets === 1 ? 'set' : 'sets'} of ${reps} ${max === 1 ? 'rep' : 'reps'}`;
	}

	const describeTarget = ({ target }: ExercisePreview) =>
		target
			? `Next target: ${formatConverted(target.weight, unit)} x ${target.reps}`
			: 'Needs a starting weight';
</script>

<Panel bind:open {title} detail={lastDone} onclose={closed}>
	{#if shortRest}
		<RestDayWarning {shortRest} />
	{/if}
	<Card as="ul" rows>
		{#each exercises as exercise, index (index)}
			<li
				class={{
					superset: exercise.superset,
					first: exercise.superset?.isFirst,
					last: exercise.superset?.isLast
				}}
			>
				<div class="words">
					<span class="name">{exercise.name}</span>
					<span class="type-secondary">{describeSets(exercise)}</span>
					{#if exercise.mainMuscles.length > 0}
						<span class="type-secondary">{exercise.mainMuscles.map(toLabel).join(', ')}</span>
					{/if}
					<span class={exercise.target ? 'target type-list-target' : 'type-secondary'}>
						{describeTarget(exercise)}
					</span>
					{#if exercise.superset}
						<span class="type-secondary">{labelSuperset(exercise.superset)}</span>
					{/if}
					{#if exercise.restSeconds !== undefined}
						<span class="type-secondary">{describeRestTime(exercise.restSeconds)}</span>
					{/if}
					{#if exercise.note !== undefined}
						<span class="type-secondary">Note: {exercise.note}</span>
					{/if}
				</div>
			</li>
		{/each}
	</Card>
	{#if isInProgress}
		<Button size="large" href="/workout">Continue workout</Button>
	{:else}
		<!-- Always here, because screen readers only announce changes to an alert they know about. -->
		<div role="alert">
			{#if problem}<WarningBox title={problem} />{/if}
		</div>
		<Button size="large" onclick={onstart}>Start {title}</Button>
	{/if}
	{#if edit}
		<div class="edit">
			{#if edit.isOffline}
				<p class="type-secondary">Editing needs a connection.</p>
			{/if}
			{#if isConfirming}
				<WarningBox title="Remove {title}?" role="alert">
					Past workouts stay in History.
					{#if edit.hasWaitingProposal}
						The change that's waiting for you on Setup can't be accepted afterwards.
					{/if}
					{#if isInProgress}
						The workout in progress on this device keeps the version it started with.
					{/if}
				</WarningBox>
				<div role="alert">
					{#if removeProblem}<WarningBox title={removeProblem} />{/if}
				</div>
				<Button
					variant="delete"
					size="large"
					disabled={edit.isOffline || isRemoving}
					onclick={remove}
				>
					Remove {title}
				</Button>
				<Button
					variant="outlined"
					size="large"
					{@attach takeFocus}
					onclick={() => (isConfirming = false)}
				>
					Keep it
				</Button>
			{:else}
				<Button
					variant="outlined"
					size="large"
					href={edit.isOffline ? undefined : '/workouts/edit'}
					query={edit.query}
					disabled={edit.isOffline}
				>
					Edit
				</Button>
				<Button
					variant="delete"
					size="large"
					disabled={edit.isOffline || edit.whyKept !== null}
					onclick={() => (isConfirming = true)}
				>
					Remove workout
				</Button>
				{#if edit.whyKept}
					<p class="type-secondary">{edit.whyKept}</p>
				{/if}
			{/if}
		</div>
	{/if}
</Panel>

<style>
	/* A bar joins the exercises of one superset, and stops short between two of them. */
	.superset {
		position: relative;
	}

	.superset::before {
		content: '';
		position: absolute;
		top: 0;
		bottom: -1px;
		left: calc(-1 * var(--space-2));
		width: 4px;
		background: var(--color-main);
	}

	.superset.first::before {
		top: var(--space-2);
		border-radius: 2px 2px 0 0;
	}

	.superset.last::before {
		bottom: var(--space-2);
		border-radius: 0 0 2px 2px;
	}

	/* Leaves no gap in the panel, and stays where screen readers can find it. */
	[role='alert']:empty {
		position: absolute;
	}

	.words {
		display: flex;
		flex-direction: column;
		justify-content: center;
		min-height: var(--height-row);
		padding: var(--space-2) 0;
		overflow-wrap: anywhere;
	}

	.words span:not(.name, .target) {
		color: var(--color-quiet);
	}

	.name {
		font-weight: 600;
	}

	.target {
		margin: var(--space-1) 0;
	}

	/* A rule parts starting the workout from changing it. */
	.edit {
		display: flex;
		flex-direction: column;
		gap: var(--space-3-5);
		padding-top: var(--space-3-5);
		border-top: 1px solid var(--color-line);
	}

	p {
		margin: 0;
		color: var(--color-quiet);
	}
</style>
