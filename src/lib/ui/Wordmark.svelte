<!-- The logo's mark beside the app's name. -->
<script lang="ts">
	import darkMark from './logo/logo-dark.svg';
	import lightMark from './logo/logo.svg';
</script>

<!-- The name beside the marks says "Ironaut", so they have no alt text of their own. -->
<span class="wordmark">
	<img class="light" src={lightMark} alt="" />
	<img class="dark" src={darkMark} alt="" />
	Ironaut
</span>

<style>
	.wordmark {
		display: flex;
		align-items: center;
		/* With the room inside the artwork, more than half the visor's width, which the mark needs clear. */
		gap: 0.25em;
		color: var(--color-text);
		font-family: var(--font-title);
		font-size: var(--text-heading);
		font-weight: 850;
		font-stretch: 125%;
		letter-spacing: -0.03em;
		line-height: 1;
	}

	img {
		flex: none;
		width: 1.6em;
		height: 1.6em;
	}

	/* The same choice of theme as `color-scheme` in app.css, which can't pick between pictures. */
	.dark,
	:global(:root[data-theme='dark']) .light {
		display: none;
	}

	:global(:root[data-theme='dark']) .dark {
		display: block;
	}

	@media (prefers-color-scheme: dark) {
		:global(:root:not([data-theme='light'])) .light {
			display: none;
		}

		:global(:root:not([data-theme='light'])) .dark {
			display: block;
		}
	}
</style>
