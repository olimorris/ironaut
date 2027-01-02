<!-- The next workout, or the one in progress. It only draws what the device has worked out. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '#lib/ui/Button.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import BrokenSetupWarning from './BrokenSetupWarning.svelte';
	import LoadPicture from './load-picture/LoadPicture.svelte';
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

	let exercises = $derived(view.preview(chosen.key));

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
	<section class="hero">
		<p class="date">{view.date}</p>
		{#if view.dayInProgress !== null}
			<p class="label">In progress</p>
		{/if}
		<!-- The name, with the load of the chosen workout's first exercise beside it. -->
		<div class="heading">
			<h1 class="type-day-name">{view.dayInProgress ?? chosen.name}</h1>
			{#if view.dayInProgress === null && exercises[0].load}
				<LoadPicture
					{...exercises[0].load}
					unit={view.unit}
					size="large"
					barRunsOffRight
					captionLead="{exercises[0].name} first,"
				/>
			{/if}
		</div>
		{#if view.dayInProgress !== null}
			<!-- Not coral, because the navigation has the coral button. -->
			<Button variant="soft" size="large" href="/workout">Continue workout</Button>
		{:else}
			<p class="last-done">
				{chosen.isNext ? 'Next workout' : 'Out of order, which is fine'}. {lastDone}
			</p>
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
			<!-- Not coral either. -->
			<Button variant="soft" size="large" onclick={start}>Start {chosen.name}</Button>
		{/if}
		<!-- Always here, because screen readers only announce changes to an alert they know about. -->
		<div role="alert">
			{#if problem && !wasEmptyPressed}<WarningBox title={problem} />{/if}
		</div>
	</section>

	<div class="main">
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
			<Targets {exercises} unit={view.unit} />
			<Button variant="outlined" size="large" onclick={startEmpty}>Start an empty workout</Button>
			<div role="alert">
				{#if problem && wasEmptyPressed}<WarningBox title={problem} />{/if}
			</div>
		{/if}

		<UnsentSets count={view.unsentSetCount} />
	</div>

	<!--
		Only a desktop and an open folding phone show these. CSS hides them elsewhere, so that folding
		remounts nothing.
	-->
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

	.today,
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

	/* The picture goes under the name when there isn't room beside it. */
	.heading {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		align-self: stretch;
		column-gap: var(--space-4);
		margin-top: var(--space-3);
	}

	h1 {
		min-width: 0;
		max-width: 100%;
		overflow-wrap: anywhere;
	}

	/* The picture and its caption take their own places beside and under the name. */
	.heading > :global(.load-picture) {
		display: contents;
	}

	.heading :global(.barbell) {
		flex: 1 1 10rem;
		/* The bar runs off the hero's edge. */
		margin-right: calc(-1 * var(--space-5));
	}

	.heading :global(:is(.dumbbell, .stack)) {
		margin-left: auto;
	}

	.hero :global(.load-picture p) {
		flex-basis: 100%;
		margin-top: var(--space-2);
		color: var(--color-text);
		font-size: var(--text-body);
		font-weight: 700;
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

	/* Two columns that meet at the fold, and scroll as one page. */
	:global(:root[data-layout='split']) .today {
		display: grid;
		/* The first column's cards reach the middle of the screen, and the second's start there. */
		grid-template-columns:
			calc(50vw - var(--room-left) - 2 * var(--page-side))
			minmax(0, 1fr);
		grid-template-areas:
			'hero side'
			'main side';
		grid-template-rows: auto 1fr;
		column-gap: calc(2 * var(--page-side));
	}

	:global(:root[data-layout='split']) .hero {
		grid-area: hero;
	}

	:global(:root[data-layout='split']) .main {
		grid-area: main;
	}

	:global(:root[data-layout='split']) .side {
		grid-area: side;
		display: flex;
		gap: var(--gap-cards);
	}

	:global(:root[data-layout='split'] main) > .today:first-child .side {
		margin-top: calc(-1 * var(--space-3));
	}

	/* Whatever else is on the page stays left of the fold too. */
	:global(:root[data-layout='split'] main:has(> .today) > :not(.today)) {
		max-width: calc(50vw - var(--room-left) - 2 * var(--page-side));
	}

	:global(:root[data-layout='split'] .column:has(.today) > [role='status'] p) {
		text-align: left;
	}

	@media (min-width: 768px) {
		:global(:where(:root:not([data-layout='split'])) main) > .today:first-child .hero {
			margin-top: 0;
		}

		:global(:where(:root:not([data-layout='split']))) .side {
			display: flex;
			margin-top: calc(var(--space-4) - var(--gap-cards));
		}
	}

	/* The hero runs across both columns and to the edges of the page, with any picture on its right. */
	@media (min-width: 1000px) {
		:global(:where(:root:not([data-layout='split']))) .today {
			display: grid;
			grid-template-columns: minmax(0, 1fr) 20rem;
			grid-template-areas:
				'hero hero'
				'main side';
			align-items: start;
			gap: var(--space-5) var(--space-4);
		}

		:global(:where(:root:not([data-layout='split']))) .hero {
			grid-area: hero;
			margin: 0 calc(-1 * var(--page-side));
			padding: var(--space-5) calc(var(--page-side) + var(--space-5));
			border-radius: 0;
		}

		:global(:where(:root:not([data-layout='split'])) main) > .today:first-child .hero {
			margin-top: calc(-1 * var(--space-5));
		}

		:global(:where(:root:not([data-layout='split']))) .main {
			grid-area: main;
		}

		:global(:where(:root:not([data-layout='split']))) .side {
			grid-area: side;
			margin-top: 0;
		}

		/* Only with a picture to draw. Words alone go under the name, as on a phone. */
		:global(:where(:root:not([data-layout='split'])))
			.hero:has(:global(:is(.barbell, .dumbbell, .stack))) {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			column-gap: var(--space-5);
			justify-items: start;
			align-content: start;
		}

		/* The name goes in the first column, and the picture beside everything in it. */
		:global(:where(:root:not([data-layout='split'])))
			.hero:has(:global(:is(.barbell, .dumbbell, .stack)))
			> * {
			grid-column: 1;
		}

		:global(:where(:root:not([data-layout='split'])))
			.hero:has(:global(:is(.barbell, .dumbbell, .stack)))
			.heading {
			display: contents;
		}

		:global(:where(:root:not([data-layout='split']))) .hero [role='alert'] {
			justify-self: stretch;
		}

		:global(:where(:root:not([data-layout='split'])))
			.hero:has(:global(:is(.barbell, .dumbbell, .stack)))
			h1 {
			grid-column: 1;
			margin-top: var(--space-3);
		}

		:global(:where(:root:not([data-layout='split'])))
			.hero:has(:global(:is(.barbell, .dumbbell, .stack)))
			:global(.load-picture) {
			display: block;
			grid-column: 2;
			/* As many rows as the first column has. */
			grid-row: 1 / span 6;
			align-self: center;
			justify-self: stretch;
			min-width: 0;
			text-align: center;
		}

		:global(:where(:root:not([data-layout='split']))) .heading :global(.barbell) {
			margin-right: calc(-1 * (var(--page-side) + var(--space-5)));
		}

		:global(:where(:root:not([data-layout='split']))) .heading :global(.after-plates) {
			width: 10rem;
		}

		:global(:where(:root:not([data-layout='split']))) .heading :global(:is(.dumbbell, .stack)) {
			justify-content: center;
			margin: 0 auto;
		}
	}
</style>
