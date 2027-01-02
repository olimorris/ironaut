<!-- New recovery codes, which are only shown once. -->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import { Copying } from './copying.svelte.ts';
	import CopyIcon from './CopyIcon.svelte';

	let { codes }: { codes: string[] } = $props();

	const copying = new Copying();
	let list: HTMLElement;

	/** So a screen reader reads it. The form that had the focus has gone, and may have been lower. */
	function start(heading: HTMLElement) {
		heading.focus({ preventScroll: true });
		scrollTo(0, 0);
	}
</script>

<Card>
	<section>
		<h2 tabindex="-1" {@attach start}>Recovery codes</h2>
		<p class="quiet">
			Save these now, because they're only shown once. Each one signs you in once if you lose your
			phone, so keep them somewhere else.
		</p>
		<div class="codes">
			<ul bind:this={list}>
				{#each codes as code (code)}
					<li>{code}</li>
				{/each}
			</ul>
		</div>
		<Button variant="soft" size="large" onclick={() => copying.copy(codes.join('\n'), list)}>
			<CopyIcon />Copy all
		</Button>
		<!-- Always here, because screen readers only announce changes to a region they know about. -->
		<p class="status" role="status">{copying.status}</p>
	</section>
</Card>

<style>
	/* A code is too long for two columns on a phone. One tap selects them all, for copying. */
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(13.5rem, 1fr));
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--text-section);
		font-weight: 600;
		text-align: center;
		user-select: all;
	}

	li {
		white-space: nowrap;
	}

	.codes {
		padding: var(--space-3) var(--space-3-5);
		border-radius: var(--radius-input);
		background: var(--color-track);
	}

	.status {
		font-size: var(--text-label);
		font-weight: 600;
		text-align: center;
	}

	.status:empty {
		position: absolute;
	}
</style>
