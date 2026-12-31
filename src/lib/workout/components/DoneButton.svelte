<script lang="ts">
	import Icon from '#lib/ui/Icon.svelte';
	import type { WorkoutComponentProps } from './types.ts';

	let { changes }: WorkoutComponentProps<'done-button'> = $props();
</script>

<button type="button" onclick={() => changes.onDone()}>
	<Icon name="check" />
	Done
</button>

<style>
	button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		width: 100%;
		min-height: var(--part-control);
		padding: var(--space-1) var(--space-4);
		border: 1.5px solid var(--part-filledge);
		border-radius: var(--radius-button);
		background: var(--part-fill);
		color: var(--part-onfill);
		font-size: var(--part-words);
		font-weight: 700;
		touch-action: manipulation;
	}
</style>
