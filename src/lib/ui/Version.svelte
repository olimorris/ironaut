<!-- Which version is running, and the commit it was built from. -->
<script lang="ts">
	import GitHubIcon from './GitHubIcon.svelte';

	interface Props {
		version?: string;
		/** The commit's hash. Null when the build couldn't read one. */
		commit?: typeof __COMMIT__;
	}

	let { version = __VERSION__, commit = __COMMIT__ }: Props = $props();

	const REPOSITORY = 'https://github.com/olimorris/ironaut';
	/** The version in `package.json` until there's a release to link to. */
	const UNRELEASED = '0.0.0';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -->
<div class="version">
	<a href={REPOSITORY} target="_blank" rel="noreferrer" aria-label="Ironaut on GitHub">
		<GitHubIcon />
	</a>
	{#if version !== UNRELEASED}
		<a href="{REPOSITORY}/releases/tag/v{version}" target="_blank" rel="noreferrer">v{version}</a>
	{/if}
	{#if commit}
		<a href="{REPOSITORY}/commit/{commit}" target="_blank" rel="noreferrer">{commit.slice(0, 7)}</a>
	{/if}
</div>

<style>
	.version {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		color: var(--color-quiet);
		font-size: var(--text-tiny);
	}

	/* The icon and text are small, so each link is padded out to a size that can be tapped. */
	a {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: var(--tap);
		min-height: var(--tap);
		color: inherit;
		text-decoration: none;
	}

	a:hover {
		color: var(--color-text);
		text-decoration: underline;
	}
</style>
