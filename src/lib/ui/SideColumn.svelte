<!--
	The navigation on a folding phone, closed or open on its side: icons at the foot of the strip that
	the clock and camera take from the screen. In the left half of an open one, CSS moves the same
	strip to the left.
-->
<script lang="ts">
	import NavLinks from './NavLinks.svelte';

	let { current }: { current: string | null } = $props();
</script>

<div class="side-column">
	<nav aria-label="Main">
		<NavLinks {current} iconsOnly />
	</nav>
</div>

<style>
	.side-column {
		position: fixed;
		top: 0;
		right: 0;
		bottom: 0;
		z-index: 1;
		display: none;
		flex-direction: column;
		align-items: center;
		width: var(--room-right);
		padding: var(--strip-top) 0 max(2.625rem, calc(var(--safe-bottom) + var(--space-2)));
		border-left: 1px solid var(--color-line);
		background: var(--color-card);
	}

	:global(:root:is([data-layout='column'], [data-layout='split'])) .side-column {
		display: flex;
	}

	/* On the outer edge, with its line on the inner one. */
	:global(:root[data-side='left']) .side-column {
		right: auto;
		left: 0;
		width: var(--room-left);
		border-right: 1px solid var(--color-line);
		border-left: 0;
	}

	/* With the keyboard up there may not be room for every link, so they scroll below the top. */
	nav {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-height: 0;
		margin-top: auto;
		/* Room for the focus outline, which scrolling would otherwise cut off. */
		padding: 5px;
		overflow-y: auto;
	}

	nav :global {
		a {
			position: relative;
			display: grid;
			flex: none;
			place-items: center;
			width: 3.5rem;
			height: 3.5rem;
			border-radius: var(--radius-round);
			color: var(--color-text);
		}

		a[aria-current='page'] {
			background: var(--color-tint);
			color: var(--color-main);
		}

		a.start {
			background: var(--color-action);
			box-shadow: 0 0 0 1.5px var(--color-actionedge);
			color: var(--color-onaction);
		}

		a.start[aria-current='page'] {
			box-shadow: 0 0 0 3px var(--color-main);
		}
	}
</style>
