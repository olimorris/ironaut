<!--
	A weight stack with its lightest plate at the top, filled down to the plate with the pin in it.
	It's the same size however many plates it has. LoadPicture captions it.
-->
<script lang="ts">
	let {
		plateCount,
		pinnedIndex
	}: {
		plateCount: number;
		/** Counted from the top, starting at 0. */
		pinnedIndex: number;
	} = $props();
</script>

<div class="stack" style:--plate-count={plateCount} aria-hidden="true">
	{#each { length: plateCount }, index}
		<span class={['stack-plate', { lifted: index <= pinnedIndex }]}>
			{#if index === pinnedIndex}
				<span class="pin"></span>
			{/if}
		</span>
	{/each}
</div>

<style>
	.stack {
		--stack-height: 200px;
		display: flex;
		flex-direction: column;
		width: 96px;
		height: var(--stack-height);
		/* The gaps get thinner when there are too many plates for 2px ones. */
		gap: min(2px, var(--stack-height) / var(--plate-count) * 0.4);
	}

	.stack-plate {
		position: relative;
		flex: 1 1 0;
		border-radius: 2px;
		background: var(--color-slab);
	}

	.lifted {
		background: var(--color-text);
	}

	/* It sticks out of the side, so that it shows against the page as well as against the plates. */
	.pin {
		position: absolute;
		top: 50%;
		right: -18px;
		width: 48px;
		height: 8px;
		border-radius: var(--radius-round);
		background: var(--color-action);
		translate: 0 -50%;
	}
</style>
