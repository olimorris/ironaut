<!-- What a proposal would do: the replay of its rules and a picture of its workout screen. -->
<script lang="ts">
	import type { WeightUnit } from '#lib/weight.ts';
	import ChangeList from './ChangeList.svelte';
	import LayoutPreview from './LayoutPreview.svelte';
	import type { ProposalPreview } from './preview.ts';

	let { preview, unit }: { preview: ProposalPreview; unit: WeightUnit } = $props();

	/** How many of the replay's sentences show before the rest are folded away. */
	const SENTENCES_SHOWN = 5;
</script>

{#if preview.replay === 'failed'}
	<p>The preview couldn't be worked out. You can still accept or reject the change.</p>
{:else if preview.replay}
	{const { summary, sentences } = $derived(preview.replay)}
	<h4>What it would have done</h4>
	<p>{summary}</p>
	{#if sentences.length > 0}
		<ChangeList changes={sentences.slice(0, SENTENCES_SHOWN)} />
	{/if}
	{#if sentences.length > SENTENCES_SHOWN}
		<details>
			<summary>More from the replay ({sentences.length - SENTENCES_SHOWN})</summary>
			<ChangeList changes={sentences.slice(SENTENCES_SHOWN)} />
		</details>
	{/if}
{/if}

{#if preview.screen}
	<h4>Workout screen</h4>
	<p class="quiet">Shown with example numbers. The controls in these pictures do nothing.</p>
	<svelte:boundary onerror={(error) => console.error("Couldn't draw the layout preview", error)}>
		<div class="layouts">
			<div>
				<h5>Current</h5>
				<LayoutPreview screen={preview.screen.current} {unit} />
			</div>
			<div>
				<h5>Proposed</h5>
				<LayoutPreview screen={preview.screen.proposed} {unit} />
			</div>
		</div>
		{#snippet failed()}
			<p>The layouts couldn't be drawn. You can still accept or reject the change.</p>
		{/snippet}
	</svelte:boundary>
{/if}

<style>
	h4,
	h5,
	p {
		margin: 0;
		overflow-wrap: anywhere;
	}

	h4,
	h5 {
		font-size: var(--text-body);
	}

	h5 {
		margin-bottom: var(--space-2);
		color: var(--color-quiet);
	}

	.quiet {
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	summary {
		min-height: var(--tap);
		padding: var(--space-3) 0;
		cursor: pointer;
	}

	/* Side by side when there's room for two screens, whatever the layout. */
	.layouts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(18rem, 100%), 1fr));
		align-items: start;
		gap: var(--gap-cards);
	}

	.layouts > div {
		min-width: 0;
	}
</style>
