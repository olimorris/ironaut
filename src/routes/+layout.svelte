<script lang="ts">
	import '@fontsource-variable/dm-sans';
	import '../app.css';
	import { page } from '$app/state';
	import Wordmark from '#lib/ui/Wordmark.svelte';

	let { children } = $props();
</script>

<div class="frame">
	<!-- The front page's heading is already the app's name. -->
	{#if page.route.id !== '/'}
		<Wordmark />
	{/if}
	{@render children()}
</div>

<style>
	.frame {
		display: flex;
		flex-direction: column;
		gap: var(--gap-sections);
		min-height: 100dvh;
		padding: calc(var(--safe-top) + var(--space-3)) calc(var(--safe-right) + var(--page-side))
			calc(var(--safe-bottom) + var(--space-7)) calc(var(--safe-left) + var(--page-side));
	}
</style>
