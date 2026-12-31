<!-- A coaching message. The renderer puts it where the setup's `position` says. -->
<script lang="ts">
	import type { WorkoutComponentProps } from './types.ts';

	let { values }: WorkoutComponentProps<'cue'> = $props();
</script>

{#if values.cueMessage?.trim()}
	<p class="panel cue">{values.cueMessage}</p>
{/if}

<style>
	.cue {
		font-size: var(--text-section);
		font-weight: 600;
		white-space: pre-line;
	}
</style>
