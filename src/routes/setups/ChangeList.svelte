<!-- What changed, one sentence to a line. The sentences can hold an agent's words: text only. -->
<script lang="ts">
	let { changes }: { changes: string[] } = $props();
</script>

<ul>
	{#each changes as change, i (i)}
		<li>{change}</li>
	{/each}
</ul>

<style>
	ul {
		margin: 0;
		padding-left: var(--space-5);
		overflow-wrap: anywhere;
	}
</style>
