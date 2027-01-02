<!-- The navigation on a phone, and on a folding phone held upright. -->
<script lang="ts">
	import NavLinks from './NavLinks.svelte';

	let { current }: { current: string | null } = $props();
</script>

<nav class="bottom-bar" aria-label="Main">
	<NavLinks {current} />
</nav>

<style>
	.bottom-bar {
		position: sticky;
		bottom: 0;
		z-index: 1;
		display: grid;
		grid-auto-columns: minmax(0, 1fr);
		grid-auto-flow: column;
		/* Start's circle then stands out of the top, and doesn't make the row taller. */
		grid-template-rows: minmax(0, 1fr);
		height: calc(var(--height-nav) + var(--safe-bottom));
		padding: var(--space-1-5) var(--space-2) var(--safe-bottom);
		border-top: 1px solid var(--color-line);
		background: var(--color-card);
	}

	/* The side strip takes its place. */
	:global(:root:is([data-layout='column'], [data-layout='split'])) .bottom-bar {
		display: none;
	}

	/* The sidebar takes its place. */
	@media (min-width: 768px) {
		:global(:where(:root:not([data-layout='split']))) .bottom-bar {
			display: none;
		}
	}

	.bottom-bar :global {
		a {
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 3px;
			border-radius: var(--radius-input-small);
			color: var(--color-quiet);
			font-size: var(--text-tiny);
			font-weight: 600;
			text-align: center;
			text-decoration: none;
		}

		a[aria-current='page'] {
			color: var(--color-main);
			font-weight: 700;
		}

		/* Its label lines up with the others, and its circle stands above the bar. */
		a.start {
			justify-content: flex-end;
			padding-bottom: 0.5625rem;
		}

		a.start .icon {
			flex: none;
			align-items: center;
			justify-content: center;
			width: 3.5rem;
			height: 3.5rem;
			border-radius: var(--radius-round);
			background: var(--color-action);
			box-shadow: 0 0 0 1.5px var(--color-actionedge);
			color: var(--color-onaction);
		}
	}
</style>
