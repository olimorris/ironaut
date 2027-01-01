<!-- Says that the latest setup can't be used, and which one is used instead. -->
<script lang="ts">
	import WarningBox from '#lib/ui/WarningBox.svelte';

	let { setupName }: { setupName: string } = $props();
</script>

<WarningBox title="Your latest setup has a mistake in it">
	<p>New workouts use {setupName} until it's fixed.</p>
</WarningBox>

<style>
	p {
		margin: 0;
	}
</style>
