<!-- The Workouts page: a row for each workout, and a preview of the one pressed. It only draws. -->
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
		/** Saves which screen workouts are done on. */
		switchScreen: (style: WorkoutStyle) => unknown;
		isSwitching: boolean;
	}
</script>

<script lang="ts">
	import type { WorkoutStyle } from '#lib/setup/edit/index.ts';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import BackToSetup from '../../routes/setups/BackToSetup.svelte';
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
		onstartempty: () => void;
		/** Called when a preview opens or closes. */
		onpreview?: (isOpen: boolean) => void;
		/** Left out where nothing can be edited, such as without a connection. */
		editing?: WorkoutEditing;
		/** What to say when `editing` is left out. */
		whyNotEditable?: string;
		/** There's no connection, which is why `editing` is left out or can't be used. */
		isOffline?: boolean;
	}

	let {
		view,
		unit,
		preview,
		problem,
		onstart,
		onstartempty,
		onpreview,
		editing,
		whyNotEditable = 'Editing your workouts needs a connection.',
		isOffline: isWithoutConnection = false
	}: Props = $props();

	let isOffline = $derived(isWithoutConnection || (editing?.isOffline ?? false));

	/** How many exercise names a row has room for. */
	const NAMES_SHOWN = 3;

	const SCREEN_NAMES = {
		'one-set': 'One set at a time',
		'one-page': 'The whole workout on one page'
	};

	let screenStyle = $derived<WorkoutStyle>(
		view?.setupForNewWorkouts.setup.screens.workoutStyle ?? 'one-page'
	);
	let otherStyle = $derived<WorkoutStyle>(screenStyle === 'one-set' ? 'one-page' : 'one-set');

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

<PageHeader title="Workouts">
	{#snippet back()}
		<BackToSetup />
	{/snippet}
</PageHeader>

{#if view}
	<div class="sections">
		{#if view.dayInProgress !== null}
			<Card as="section" class="in-progress">
				<p class="label type-secondary">In progress</p>
				<h2 class="type-section-heading">{view.dayInProgress}</h2>
				<Button size="large" href="/workout">Continue workout</Button>
			</Card>
		{/if}
		{#if view.isReceivedSetupBroken}
			<BrokenSetupWarning setupName={view.setupForNewWorkouts.setup.name} />
		{/if}

		{#if view.offers.length > 0}
			<Card as="section" rows>
				<h2 class="label type-secondary">Not saved to your setup yet</h2>
				{#each view.offers as offer (offer.id)}
					<ListRow
						title={offer.title}
						detail={offer.detail}
						href="/workouts/offer"
						query="?id={offer.id}"
					/>
				{/each}
			</Card>
		{/if}

		<Card as="section" class="start-empty">
			<Button
				variant="soft"
				size="large"
				disabled={view.dayInProgress !== null}
				onclick={onstartempty}
			>
				Start empty workout
			</Button>
			{#if view.dayInProgress !== null}
				<p class="quiet type-secondary">Finish the workout in progress before you start another.</p>
			{/if}
			<!-- Always here, because screen readers only announce changes to an alert they know about. -->
			<div class="problem" role="alert">
				{#if problem && !isOpen}<WarningBox title={problem} />{/if}
			</div>
		</Card>

		<Card as="ul" rows class="workouts">
			{#each view.workouts as workout (workout.key)}
				<li>
					<ListRow
						title={workout.name}
						detail={shorten(workout.exerciseNames)}
						lines={[
							describeLastDone(workout.lastDone),
							...(workout.isNext ? ['Next workout'] : [])
						]}
						onclick={() => open(workout.key)}
					/>
				</li>
			{/each}
		</Card>

		<Card class="edits">
			{#if editing}
				{#if editing.isOffline}
					<p class="quiet type-secondary">Editing your workouts needs a connection.</p>
				{/if}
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
			{:else}
				<p class="quiet type-secondary">{whyNotEditable}</p>
			{/if}
		</Card>

		<Card as="section" class="screen-choice">
			<p class="label type-secondary">Workout screen</p>
			<h2 class="type-section-heading">{SCREEN_NAMES[screenStyle]}</h2>
			<!-- Without a connection it's shown, but can't be used. A setup that can't be read has none. -->
			{#if editing || isOffline}
				{#if editing?.hasWaitingProposal && !isOffline}
					<p class="quiet type-secondary">
						A change is waiting for you on Setup. It can't be accepted after you switch.
					</p>
				{/if}
				{#if isOffline}
					<p class="quiet type-secondary">Switching screens needs a connection.</p>
				{/if}
				<Button
					variant="soft"
					size="large"
					disabled={isOffline || editing?.isSwitching}
					onclick={() => editing?.switchScreen(otherStyle)}
				>
					Switch to {SCREEN_NAMES[otherStyle].toLowerCase()}
				</Button>
			{/if}
			<p class="quiet type-secondary">A workout in progress keeps the screen it started with.</p>
		</Card>
	</div>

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

	h2 {
		overflow-wrap: anywhere;
	}

	.label {
		color: var(--color-quiet);
		font-weight: 600;
	}

	h2.label {
		padding: var(--space-3) 0 var(--space-1);
	}

	.quiet {
		color: var(--color-quiet);
	}

	.problem:empty {
		position: absolute;
	}

	.sections,
	.sections > :global(.in-progress),
	.sections > :global(.start-empty),
	.sections > :global(.edits),
	.sections > :global(.screen-choice) {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.sections {
		gap: var(--gap-cards);
	}
</style>
