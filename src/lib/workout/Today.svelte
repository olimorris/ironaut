<!-- The next workout, or the one in progress. It only draws what the device has worked out. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '#lib/ui/Button.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import BrokenSetupWarning from './BrokenSetupWarning.svelte';
	import RestDayWarning from './RestDayWarning.svelte';
	import LastWeek from './today/LastWeek.svelte';
	import RecentWorkouts from './today/RecentWorkouts.svelte';
	import type { TodayScreen } from './today/screen.ts';
	import Targets from './today/Targets.svelte';
	import UnsentSets from './UnsentSets.svelte';

	interface Props {
		view: TodayScreen;
		/** Why a workout couldn't be started. */
		problem: string | null;
		/** Whether a change to the setup is waiting to be reviewed. */
		isChangeWaiting?: boolean;
		onstart: (dayKey: string) => void;
		onstartempty: () => void;
	}

	let { view, problem, isChangeWaiting = false, onstart, onstartempty }: Props = $props();

	/** Null until another workout than the next one is chosen. */
	let chosenKey = $state<string | null>(null);
	/** The chosen one can have left the setup since. */
	let chosen = $derived(
		view.workouts.find(({ key }) => key === chosenKey) ??
			view.workouts.find(({ isNext }) => isNext)!
	);
	let lastDone = $derived(
		chosen.lastDone === null ? 'Not done yet' : `Last done ${chosen.lastDone.toLowerCase()}`
	);

	/** A problem is shown beside the button that was pressed. */
	let wasEmptyPressed = $state(false);

	function start() {
		wasEmptyPressed = false;
		onstart(chosen.key);
	}

	function startEmpty() {
		wasEmptyPressed = true;
		onstartempty();
	}
</script>

<div class="today">
	<div class="main">
		<section class="hero">
			<p class="date">{view.date}</p>
			{#if view.dayInProgress !== null}
				<p class="label">In progress</p>
				<h1 class="type-day-name">{view.dayInProgress}</h1>
				<!-- Not coral, because the navigation has the coral button. -->
				<Button variant="soft" size="large" href="/workout">Continue workout</Button>
			{:else}
				<p class="label">{chosen.isNext ? 'Next workout' : 'Out of order, which is fine'}</p>
				<h1 class="type-day-name">{chosen.name}</h1>
				<p>{lastDone}</p>
				{#if view.workouts.length > 1}
					<div class="choices" role="group" aria-label="Choose a workout">
						{#each view.workouts as workout (workout.key)}
							<button
								type="button"
								aria-pressed={workout.key === chosen.key}
								onclick={() => (chosenKey = workout.key)}
							>
								{workout.name}
							</button>
						{/each}
					</div>
				{/if}
				<Button variant="soft" size="large" onclick={start}>Start {chosen.name}</Button>
			{/if}
			<!-- Always here, because screen readers only announce changes to an alert they know about. -->
			<div role="alert">
				{#if problem && !wasEmptyPressed}<WarningBox title={problem} />{/if}
			</div>
		</section>

		{#if view.dayInProgress === null}
			{#if view.isReceivedSetupBroken}
				<BrokenSetupWarning setupName={view.setupForNewWorkouts.setup.name} />
			{/if}
			{#if view.shortRest}
				<RestDayWarning shortRest={view.shortRest} />
			{/if}
		{/if}

		{#if isChangeWaiting}
			<a class="banner" href={resolve('/setups')}>
				<span>A change to your setup is waiting</span>
				<Icon name="right" size={18} />
			</a>
		{/if}

		{#if view.dayInProgress === null}
			<Targets exercises={view.preview(chosen.key)} unit={view.unit} />
			<Button variant="outlined" size="large" onclick={startEmpty}>Start an empty workout</Button>
			<div role="alert">
				{#if problem && wasEmptyPressed}<WarningBox title={problem} />{/if}
			</div>
		{/if}

		<UnsentSets count={view.unsentSetCount} />
	</div>

	<!-- Only a desktop shows these. CSS hides them elsewhere, so that folding remounts nothing. -->
	<div class="side">
		<LastWeek days={view.lastWeek} />
		<RecentWorkouts workouts={view.recent} />
	</div>
</div>

<style>
	.today,
	.main,
	.side {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.main {
		gap: var(--gap-cards);
	}

	.side {
		display: none;
		gap: var(--space-4);
	}

	.hero {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		margin: 0 calc(-1 * var(--section-bleed));
		padding: var(--space-5);
		border-radius: var(--radius-section);
		background: var(--color-hero);
	}

	/* At the top of the page it reaches the edge of the screen. */
	:global(main) > .today:first-child .hero {
		margin-top: calc(-1 * var(--space-3));
	}

	p {
		margin: 0;
	}

	.date,
	.label {
		font-weight: 600;
	}

	.label {
		margin-top: var(--space-3);
		font-size: var(--text-label);
	}

	h1 {
		max-width: 100%;
		overflow-wrap: anywhere;
	}

	.choices {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
		max-width: 100%;
		margin-top: var(--space-4);
		padding: var(--space-1);
		border-radius: var(--radius-stepper);
		background: var(--color-tile);
	}

	.choices button {
		flex: 1 0 auto;
		min-width: 5rem;
		max-width: 100%;
		min-height: var(--tap);
		padding: var(--space-1) var(--space-4);
		border: 2px solid transparent;
		border-radius: var(--radius-tile);
		background: transparent;
		color: var(--color-text);
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.choices button[aria-pressed='true'] {
		border-color: var(--color-main);
		background: var(--color-card);
		color: var(--color-main);
		font-weight: 700;
	}

	/* The page's own buttons stand out from the hero. */
	.hero > :global(.button) {
		max-width: 100%;
		margin-top: var(--space-3);
		background: var(--color-card);
		overflow-wrap: anywhere;
	}

	[role='alert'] {
		align-self: stretch;
	}

	[role='alert'] > :global(*) {
		margin-top: var(--space-3);
	}

	/* Leaves no gap in the page, and stays where screen readers can find it. */
	[role='alert']:empty {
		position: absolute;
	}

	.banner {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-height: var(--height-button);
		padding: var(--space-2) var(--space-4);
		border-radius: var(--radius-tile);
		background: var(--color-tint);
		font-weight: 700;
		text-decoration: none;
	}

	@media (min-width: 768px) {
		:global(:where(:root:not([data-layout='split'])) main) > .today:first-child .hero {
			margin-top: 0;
		}

		:global(:where(:root:not([data-layout='split']))) .side {
			display: flex;
		}

		:global(:where(:root:not([data-layout='split']))) .today {
			gap: var(--space-4);
		}
	}

	@media (min-width: 1000px) {
		:global(:where(:root:not([data-layout='split']))) .today {
			display: grid;
			grid-template-columns: minmax(0, 1fr) 20rem;
			align-items: start;
		}
	}
</style>
