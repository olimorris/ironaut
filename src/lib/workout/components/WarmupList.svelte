<!-- The warm-up sets, which can be folded away. Draws nothing when the exercise has none. -->
<script lang="ts">
	import { formatWeight } from './target-text.ts';
	import type { WorkoutComponentProps } from './types.ts';

	let { options, values }: WorkoutComponentProps<'warmup-list'> = $props();
</script>

{#if values.warmupSets.length > 0}
	<details class="panel warmup-list" open={options.open ?? false}>
		<summary class="panel-label">Warm-up sets ({values.warmupSets.length})</summary>
		<ol>
			{#each values.warmupSets as set, index (index)}
				<li>{formatWeight(set.weight, values.unit)} x {set.reps}</li>
			{/each}
		</ol>
	</details>
{/if}

<style>
	/* The summary supplies the height, so the whole box above and below it can be tapped. */
	details.warmup-list {
		margin-block: calc(-1 * var(--space-3));
	}

	summary {
		min-height: var(--tap);
		/* Centres the words and keeps the triangle, which `display: flex` would remove. */
		line-height: var(--tap);
		cursor: pointer;
	}

	ol {
		margin: 0;
		padding: 0 0 var(--space-3);
		list-style: none;
		font-size: var(--text-section);
		font-weight: 600;
	}

	li + li {
		margin-top: var(--space-1);
	}
</style>
