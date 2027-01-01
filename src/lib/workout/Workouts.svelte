<!-- The Workouts page: a card for each workout, and a preview of the one pressed. It only draws. -->
<script lang="ts" module>
	export interface WorkoutEditing {
		/** The workouts in the setup that would be edited. */
		workoutKeys: ReadonlySet<string>;
		hasWaitingProposal: boolean;
		isOffline: boolean;
		/** Why a workout can't be removed, or null if it can. */
		whyKept: (dayKey: string) => string | null;
		/** Returns why the workout wasn't removed, or null once it has been. */
		remove: (dayKey: string) => Promise<string | null>;
	}
</script>

<script lang="ts">
	import { getContext } from 'svelte';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import { IS_PROPOSAL_WAITING } from '#lib/ui/NavLinks.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import BrokenSetupWarning from './BrokenSetupWarning.svelte';
	import WorkoutPreview from './WorkoutPreview.svelte';
	import type { WeightUnit } from '#lib/weight.ts';
	import type { ExercisePreview, WorkoutsView } from './workouts.ts';

	interface Props {
		/** Undefined until the device has been read. */
		view: WorkoutsView | undefined;
		unit: WeightUnit;
		preview: (dayKey: string) => ExercisePreview[];
		/** Why a workout couldn't be started. */
		problem: string | null;
		onstart: (dayKey: string) => void;
		/** Called when a preview opens or closes. */
		onpreview?: (isOpen: boolean) => void;
		/** Left out where nothing can be edited, such as without a connection. */
		editing?: WorkoutEditing;
		/** What to say when `editing` is left out. */
		whyNotEditable?: string;
	}

	let {
		view,
		unit,
		preview,
		problem,
		onstart,
		onpreview,
		editing,
		whyNotEditable = 'Editing your workouts needs a connection.'
	}: Props = $props();

	/** How many exercise names a card has room for. */
	const NAMES_SHOWN = 3;

	const isProposalWaiting = getContext<(() => boolean) | undefined>(IS_PROPOSAL_WAITING);

	let openKey = $state<string | null>(null);
	let isOpen = $state(false);
	/** Stays set while the panel closes. */
	let opened = $derived(view?.workouts.find(({ key }) => key === openKey));

	function open(dayKey: string) {
		openKey = dayKey;
		isOpen = true;
		onpreview?.(true);
	}

	function shorten(names: readonly string[]): string {
		const shown = names.slice(0, NAMES_SHOWN).join(', ');
		const more = names.length - NAMES_SHOWN;
		return more > 0 ? `${shown} and ${more} more` : shown;
	}

	const describeLastDone = (lastDone: string | null) =>
		lastDone === null ? 'Not done yet' : `Last done: ${lastDone}`;
</script>

<PageHeader title="Workouts" />

<Card rows>
	<ListRow
		title="Setup"
		detail={isProposalWaiting?.()
			? 'A change is waiting for you to accept or reject'
			: 'See your setup, or import and export it'}
		href="/setups"
	/>
</Card>

{#if view}
	{#if view.dayInProgress !== null}
		<Card as="section">
			<p class="label">In progress</p>
			<h2>{view.dayInProgress}</h2>
			<Button size="large" href="/workout">Continue workout</Button>
		</Card>
	{/if}
	{#if view.isReceivedSetupBroken}
		<BrokenSetupWarning setupName={view.setupForNewWorkouts.setup.name} />
	{/if}

	<ul class="workouts">
		{#each view.workouts as workout (workout.key)}
			<li>
				<Card rows>
					<ListRow
						title={workout.name}
						detail={shorten(workout.exerciseNames)}
						lines={[
							describeLastDone(workout.lastDone),
							...(workout.isNext ? ['Next workout'] : [])
						]}
						onclick={() => open(workout.key)}
					/>
				</Card>
			</li>
		{/each}
	</ul>

	{#if editing}
		{#if editing.isOffline}
			<p class="quiet">Editing your workouts needs a connection.</p>
		{/if}
		<div class="edits">
			<!-- A link can't be disabled, so without a connection these are buttons. -->
			<Button
				variant="soft"
				size="large"
				href={editing.isOffline ? undefined : '/workouts/edit'}
				query="?add"
				disabled={editing.isOffline}
			>
				Add workout
			</Button>
			<Button
				variant="outlined"
				size="large"
				href={editing.isOffline ? undefined : '/workouts/edit'}
				query="?order"
				disabled={editing.isOffline}
			>
				Change order
			</Button>
		</div>
	{:else}
		<p class="quiet">{whyNotEditable}</p>
	{/if}

	<WorkoutPreview
		bind:open={isOpen}
		edit={editing && opened && editing.workoutKeys.has(opened.key)
			? {
					query: `?workout=${encodeURIComponent(opened.key)}`,
					isOffline: editing.isOffline,
					hasWaitingProposal: editing.hasWaitingProposal,
					whyKept: editing.whyKept(opened.key),
					remove: () => editing.remove(opened.key)
				}
			: undefined}
		title={opened?.name ?? ''}
		lastDone={describeLastDone(opened?.lastDone ?? null)}
		exercises={isOpen && opened ? preview(opened.key) : []}
		{unit}
		shortRest={view.dayInProgress === null ? view.shortRest : null}
		isInProgress={view.dayInProgress !== null}
		{problem}
		onstart={() => opened && onstart(opened.key)}
		onclose={() => onpreview?.(false)}
	/>
{/if}

<style>
	p {
		margin: 0;
	}

	.label {
		color: var(--color-quiet);
		font-size: var(--text-label);
		font-weight: 600;
	}

	h2 {
		overflow-wrap: anywhere;
	}

	.quiet {
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	.edits {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	h2 + :global(a) {
		margin-top: var(--space-3);
	}

	.workouts {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
