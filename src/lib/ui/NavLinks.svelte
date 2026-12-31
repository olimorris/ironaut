<!-- The navigation links. The bottom bar, side strip and sidebar each style them. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from './Icon.svelte';
	import { navLinks } from './navigation.ts';

	interface Props {
		/** The route of the page that's open. */
		current: string | null;
		/** Keeps the names for screen readers only. */
		iconsOnly?: boolean;
	}

	let { current, iconsOnly = false }: Props = $props();
</script>

{#each navLinks as link (link.href)}
	<a href={resolve(link.href as '/')} aria-current={link.href === current ? 'page' : undefined}>
		<Icon name={link.icon} />
		<span class={{ 'visually-hidden': iconsOnly }}>{link.label}</span>
	</a>
{/each}
