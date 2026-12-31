<!-- Says that some sets are only on this device. Draws nothing once the server has them all. -->
<script lang="ts">
	let { count }: { count: number } = $props();
</script>

<!-- Always here, because screen readers only announce changes to a status they know about. -->
<p role="status">
	{#if count === 1}
		1 set not sent yet. It's saved on this device.
	{:else if count > 1}
		{count} sets not sent yet. They're saved on this device.
	{/if}
</p>

<style>
	p {
		margin: 0;
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	/* Leaves no gap in the page, and stays where screen readers can find it. */
	p:empty {
		position: absolute;
	}
</style>
