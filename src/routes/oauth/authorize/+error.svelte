<script lang="ts">
	import { page } from '$app/state';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Icon from '#lib/ui/Icon.svelte';
</script>

<svelte:head>
	<title>This app can't connect - Ironaut</title>
</svelte:head>

<div class="refused">
	<Card>
		<div class="words">
			<Icon name="warning" size={44} />
			<h1 class="type-screen-title">This app can't connect</h1>
			<p>{page.error?.message} Nothing was shared with it.</p>
			<Button size="large" href="/">Go to Ironaut</Button>
		</div>
	</Card>
</div>

<style>
	.refused {
		width: 100%;
		margin: auto 0;
		text-align: center;
	}

	.words {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-3);
	}

	h1 {
		max-width: 100%;
		overflow-wrap: anywhere;
	}

	p {
		margin: 0;
		color: var(--color-quiet);
		overflow-wrap: anywhere;
	}

	/* On a folding phone open on its side, it stays left of the fold. */
	:global(:root[data-layout='split']) .refused {
		max-width: calc(50vw - var(--room-left) - 2 * var(--page-side));
	}

	@media (min-width: 768px) {
		:global(:where(:root:not([data-layout='split']))) .refused {
			max-width: 26rem;
			margin: auto;
		}
	}
</style>
