<!-- The exercise after this one. The renderer leaves it out when the setup hides it. -->
<script lang="ts">
	import type { WorkoutComponentProps } from './types.ts';

	let { values }: WorkoutComponentProps<'up-next'> = $props();
</script>

<div class="panel up-next">
	{#if values.nextExercise === null}
		<p class="panel-label">This is the last exercise</p>
	{:else}
		<p class="panel-label">Up next</p>
		<p class="exercise">{values.nextExercise}</p>
	{/if}
</div>

<style>
	.up-next {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-1) var(--space-3);
		padding-top: var(--space-3);
		border-top: 1px solid var(--color-line);
	}

	.exercise {
		margin: 0;
		font-size: var(--text-section);
		font-weight: 700;
	}
</style>
