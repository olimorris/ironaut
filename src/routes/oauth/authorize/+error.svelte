<script lang="ts">
	import { page } from '$app/state';
	import Button from '#lib/ui/Button.svelte';
	import Icon from '#lib/ui/Icon.svelte';
</script>

<svelte:head>
	<title>This app can't connect - Ironaut</title>
</svelte:head>

<div class="refused">
	<Icon name="warning" size={44} />
	<h1>This app can't connect</h1>
	<p>{page.error?.message} Nothing was shared with it.</p>
	<Button size="large" href="/">Go to Ironaut</Button>
</div>

<style>
	.refused {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-3);
		width: 100%;
		max-width: 24rem;
		margin: auto;
		text-align: center;
	}

	h1 {
		font-size: var(--text-heading);
	}

	p {
		margin: 0;
		color: var(--color-quiet);
		overflow-wrap: anywhere;
	}
</style>
