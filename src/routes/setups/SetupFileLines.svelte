<!-- The lines of the setup file that a proposal changes. They can hold an agent's words: text only. -->
<script lang="ts">
	import type { FileLine } from './change-review.ts';

	let { lines }: { lines: FileLine[] } = $props();

	const MARKS: Record<FileLine['kind'], string> = { same: ' ', removed: '-', added: '+', gap: ' ' };
</script>

<!-- It takes the focus so that the keyboard can scroll long lines. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="file" role="region" aria-label="Changed lines of your setup file" tabindex="0">
	<div class="lines">
		{#each lines as { kind, text }, i (i)}
			<div class="line {kind}">{MARKS[kind]} {text}</div>
		{/each}
	</div>
</div>

<style>
	.file {
		overflow-x: auto;
		padding: var(--space-2) 0;
		border: 1px solid var(--color-line);
		border-radius: var(--radius-tile);
		font-family: ui-monospace, monospace;
		font-size: var(--text-tiny);
	}

	/* As wide as the longest line, so that every line's colour reaches its end. */
	.lines {
		width: max-content;
		min-width: 100%;
	}

	.line {
		padding: 0 var(--space-3);
		white-space: pre;
	}

	.removed {
		background: var(--color-note);
		color: var(--color-onnote);
	}

	.added {
		background: var(--color-done);
		color: var(--color-ondone);
	}

	.gap {
		color: var(--color-quiet);
	}
</style>
