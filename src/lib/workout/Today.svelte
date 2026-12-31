<!-- The next workout, or the one in progress. It only draws what the device has worked out. -->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import type { TodayView } from './today.ts';
	import UnsentSets from './UnsentSets.svelte';

	interface Props {
		view: TodayView;
		/** Why a workout couldn't be started. */
		problem: string | null;
		onstart: (dayKey: string) => void;
	}

	let { view, problem, onstart }: Props = $props();

	const countDays = (count: number, kind: string) =>
		`${count} ${kind} ${count === 1 ? 'day' : 'days'}`;

	let restAdvice = $derived.by(() => {
		if (!view.shortRest) return null;
		const { fullDaysRested, minRestDays } = view.shortRest;
		const rested = fullDaysRested === 0 ? 'no full days' : countDays(fullDaysRested, 'full');
		return `You've had ${rested} of rest since your last workout. Your setup asks for ${countDays(minRestDays, 'rest')}, but you can still start.`;
	});
</script>

{#if view.dayInProgress !== null}
	<Card as="section">
		<p class="label">In progress</p>
		<h2>{view.dayInProgress}</h2>
		<Button size="large" href="/workout">Continue workout</Button>
	</Card>
{:else}
	{#if view.isReceivedSetupBroken}
		<WarningBox title="Your latest setup has a mistake in it">
			<p>New workouts use {view.setupForNewWorkouts.setup.name} until it's fixed.</p>
		</WarningBox>
	{/if}
	{#if restAdvice}
		<WarningBox title="Rest day">
			<p>{restAdvice}</p>
		</WarningBox>
	{/if}

	<Card as="section">
		<p class="label">Next workout</p>
		<h2>{view.nextDay.name}</h2>
		<ul>
			{#each view.nextDay.exerciseNames as name, index (index)}
				<li>{name}</li>
			{/each}
		</ul>
		<Button size="large" onclick={() => onstart(view.nextDay.key)}>
			Start {view.nextDay.name}
		</Button>
	</Card>

	{#if view.otherDays.length > 0}
		<section class="others">
			<h2>Do another day</h2>
			<Card as="ul" rows>
				{#each view.otherDays as day (day.key)}
					<li>
						<ListRow title={day.name} detail={day.exerciseNames.join(', ')}>
							{#snippet end()}
								<Button
									variant="soft"
									aria-label="Start {day.name}"
									onclick={() => onstart(day.key)}
								>
									Start
								</Button>
							{/snippet}
						</ListRow>
					</li>
				{/each}
			</Card>
		</section>
	{/if}
{/if}

<!-- Always here, because screen readers only announce changes to an alert they know about. -->
<div role="alert">
	{#if problem}<WarningBox title={problem} />{/if}
</div>

<UnsentSets count={view.unsentSetCount} />

<style>
	p {
		margin: 0;
	}

	.label {
		color: var(--color-quiet);
		font-size: var(--text-label);
		font-weight: 600;
	}

	ul {
		margin: var(--space-2) 0 var(--space-4);
		padding: 0;
		list-style: none;
	}

	.others {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	h2 + :global(a) {
		margin-top: var(--space-3);
	}

	/* Leaves no gap in the page, and stays where screen readers can find it. */
	[role='alert']:empty {
		position: absolute;
	}
</style>
