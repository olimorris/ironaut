<!-- The navigation on a desktop. -->
<script lang="ts">
	import NavLinks from './NavLinks.svelte';
	import Version from './Version.svelte';
	import Wordmark from './Wordmark.svelte';

	let { current }: { current: string | null } = $props();
</script>

<nav class="sidebar" aria-label="Main">
	<div class="brand"><Wordmark /></div>
	<NavLinks {current} />
	<!-- Anyone can open the offline page, so it doesn't say which version this is. -->
	{#if current !== '/offline'}
		<div class="foot"><Version /></div>
	{/if}
</nav>

<style>
	.sidebar {
		position: sticky;
		top: 0;
		display: none;
		flex: none;
		flex-direction: column;
		gap: var(--space-1);
		width: calc(13.25rem + var(--safe-left));
		height: 100dvh;
		overflow-y: auto;
		padding: calc(var(--space-5) + var(--safe-top)) var(--space-3-5)
			calc(var(--space-5) + var(--safe-bottom)) calc(var(--space-3-5) + var(--safe-left));
		border-right: 1px solid var(--color-line);
		background: var(--color-card);
	}

	@media (min-width: 768px) {
		:global(:where(:root:not([data-layout='split']))) .sidebar {
			display: flex;
		}
	}

	.brand {
		padding: 0 var(--space-3) var(--space-5);
	}

	/* At the bottom, or after the links if the window is too short for that. */
	.foot {
		flex: none;
		margin-top: auto;
		padding-top: var(--space-3);
	}

	/* The navigation links only, which are the direct children. */
	.sidebar :global {
		> a {
			display: flex;
			flex: none;
			align-items: center;
			gap: var(--space-3);
			min-height: var(--tap);
			padding: 0 var(--space-3);
			border-radius: var(--radius-input);
			color: var(--color-quiet);
			font-weight: 500;
			text-decoration: none;
		}

		> a:hover {
			color: var(--color-text);
		}

		> a[aria-current='page'] {
			background: var(--color-tint);
			color: var(--color-main);
			font-weight: 700;
		}

		> a.start {
			justify-content: center;
			padding-block: var(--space-2);
			border-radius: var(--radius-button);
			background: var(--color-action);
			box-shadow: 0 0 0 1.5px var(--color-actionedge);
			color: var(--color-onaction);
			font-weight: 700;
		}

		/* Lets a long workout name be cut short, and not widen the button. */
		> a.start > :not(.icon) {
			min-width: 0;
		}

		> a.start[aria-current='page'] {
			box-shadow: 0 0 0 3px var(--color-main);
		}

		> a.start .short {
			display: none;
		}

		/* One line, so the button keeps its height. Screen readers get the whole name from its label. */
		> a.start .full {
			display: block;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
	}
</style>
