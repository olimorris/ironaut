<!-- A workout's exercises in order, each with its target and what was done last time. -->
<script lang="ts">
	import Card from '#lib/ui/Card.svelte';
	import type { WeightUnit } from '#lib/weight.ts';
	import type { ExercisePreview } from '../workouts.ts';

	let { exercises, unit }: { exercises: readonly ExercisePreview[]; unit: WeightUnit } = $props();

	/** Such as "100 × 5", or "8, 7 reps" with no weight. */
	function writeLift(weight: number, reps: readonly number[]): string {
		const allReps = reps.join(', ');
		if (weight !== 0) return `${weight} × ${allReps}`;
		return `${allReps} ${reps.length === 1 && reps[0] === 1 ? 'rep' : 'reps'}`;
	}
</script>

<Card as="section" rows>
	<div class="head">
		<h2 class="type-section-heading">Today's targets</h2>
		<span class="quiet">
			{exercises.length}
			{exercises.length === 1 ? 'exercise' : 'exercises'}, weights in {unit}
		</span>
	</div>
	<!-- Each row says which is which to a screen reader. -->
	<div class="columns quiet" aria-hidden="true">
		<span class="last-column">Last time</span>
		<span class="target-column">Target</span>
	</div>
	<ol>
		{#each exercises as { name, target, lastResult }, index (index)}
			<li>
				<span class="name">{name}</span>
				{#if target}
					<span class="target type-list-target">
						<span class="visually-hidden">target</span>
						{writeLift(target.weight, [target.reps])}
					</span>
				{:else}
					<span class="target quiet">Needs a starting weight</span>
				{/if}
				{#if lastResult}
					<span class="last quiet">
						<span class="prefix">last</span>
						{writeLift(lastResult.weight, lastResult.reps)}
					</span>
				{/if}
			</li>
		{/each}
	</ol>
</Card>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-1) var(--space-3);
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--color-line);
	}

	.quiet {
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	.columns {
		display: none;
	}

	ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr) fit-content(55%);
		align-items: center;
		column-gap: var(--space-3);
		min-height: var(--height-row);
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--color-line);
		overflow-wrap: anywhere;
	}

	li:last-child {
		border-bottom: 0;
	}

	.name {
		grid-column: 1;
		grid-row: 1 / span 2;
		font-weight: 600;
	}

	.target,
	.last {
		grid-column: 2;
		text-align: right;
	}

	/* With no last result, the target has both lines. */
	.target:last-child {
		grid-row: 1 / span 2;
	}

	/* On a desktop they're in columns of their own, under headings. */
	@media (min-width: 768px) {
		:global(:where(:root:not([data-layout='split']))) .columns,
		:global(:where(:root:not([data-layout='split']))) li {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(0, 10rem) minmax(0, 9rem);
			column-gap: var(--space-3);
		}

		:global(:where(:root:not([data-layout='split']))) .columns {
			padding-top: var(--space-2);
			text-align: right;
		}

		:global(:where(:root:not([data-layout='split']))) .name,
		:global(:where(:root:not([data-layout='split']))) .target,
		:global(:where(:root:not([data-layout='split']))) .target:last-child,
		:global(:where(:root:not([data-layout='split']))) .last {
			grid-row: 1;
		}

		:global(:where(:root:not([data-layout='split']))) .last,
		:global(:where(:root:not([data-layout='split']))) .last-column {
			grid-column: 2;
		}

		:global(:where(:root:not([data-layout='split']))) .target,
		:global(:where(:root:not([data-layout='split']))) .target-column {
			grid-column: 3;
		}

		/* The heading says it. A screen reader still gets it. */
		:global(:where(:root:not([data-layout='split']))) .prefix {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}
</style>
