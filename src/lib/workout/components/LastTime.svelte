<!-- What was done on this equipment before: the last session, or as many as the setup asks for. -->
<script lang="ts">
	import { formatDay, setLines } from './last-time-text.ts';
	import type { WorkoutComponentProps } from './types.ts';

	let { options, values }: WorkoutComponentProps<'last-time'> = $props();

	let sessions = $derived(values.previousSessions.slice(0, options.sessions ?? 1));
</script>

<div class="panel last-time">
	<p class="panel-label">Last time</p>
	{#each sessions as session, index (index)}
		<div class="session">
			<p class="panel-label"><time datetime={session.date}>{formatDay(session.date)}</time></p>
			{#each setLines(session.sets, values.unit) as line, lineIndex (lineIndex)}
				<p class="sets">{line}</p>
			{/each}
		</div>
	{:else}
		<p class="sets">No previous session on this equipment</p>
	{/each}
</div>

<style>
	.session {
		margin-top: var(--space-2);
	}

	.sets {
		margin: 0;
		font-size: var(--text-section);
		font-weight: 600;
	}
</style>
