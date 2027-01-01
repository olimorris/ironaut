<!-- The navigation links. The bottom bar, side strip and sidebar each style them. -->
<script lang="ts" module>
	/** The context key for a `() => boolean`. While it's true, the Workouts link is marked. */
	export const IS_PROPOSAL_WAITING = Symbol('is a setup proposal waiting');
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import { getContext } from 'svelte';
	import Icon from './Icon.svelte';
	import { navLinks } from './navigation.ts';

	interface Props {
		/** The route of the page that's open. */
		current: string | null;
		/** Keeps the names for screen readers only. */
		iconsOnly?: boolean;
	}

	let { current, iconsOnly = false }: Props = $props();

	const isProposalWaiting = getContext<(() => boolean) | undefined>(IS_PROPOSAL_WAITING);
</script>

{#each navLinks as link (link.href)}
	{const isMarked = $derived(link.href === '/workouts' && isProposalWaiting?.())}
	<a href={resolve(link.href as '/')} aria-current={link.href === current ? 'page' : undefined}>
		<span class="icon">
			<Icon name={link.icon} />
			{#if isMarked}<span class="waiting-dot"></span>{/if}
		</span>
		<span class={{ 'visually-hidden': iconsOnly }}>{link.label}</span>
		{#if isMarked}<span class="visually-hidden">(a change is waiting)</span>{/if}
	</a>
{/each}

<style>
	.icon {
		position: relative;
		display: flex;
	}

	.waiting-dot {
		position: absolute;
		top: -2px;
		right: -3px;
		width: 10px;
		height: 10px;
		border-radius: var(--radius-round);
		background: var(--color-main);
		box-shadow: 0 0 0 2px var(--color-card);
	}
</style>
