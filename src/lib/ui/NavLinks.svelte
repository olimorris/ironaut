<!-- The navigation links. The bottom bar, side strip and sidebar each style them. -->
<script lang="ts" module>
	/** The context key for a `() => boolean`. While it's true, the Setup link is marked. */
	export const IS_PROPOSAL_WAITING = Symbol('is a setup proposal waiting');
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		START_FROM_NAVIGATION,
		type StartFromNavigation
	} from '#lib/offline/start-from-navigation.svelte.ts';
	import { getContext } from 'svelte';
	import Icon from './Icon.svelte';
	import { isCurrentLink, navLinks } from './navigation.ts';

	interface Props {
		/** The route of the page that's open. */
		current: string | null;
		/** Keeps the names for screen readers only. */
		iconsOnly?: boolean;
	}

	let { current, iconsOnly = false }: Props = $props();

	const isProposalWaiting = getContext<(() => boolean) | undefined>(IS_PROPOSAL_WAITING);
	/** Left out where a navigation is drawn on its own, as in tests. */
	const start = getContext<StartFromNavigation | undefined>(START_FROM_NAVIGATION);

	/** Such as "Start Push". It's Start's name for screen readers, and the words in the sidebar. */
	let startName = $derived.by(() => {
		const target = start?.target;
		if (!target) return 'Start';
		return `${target.isInProgress ? 'Continue' : 'Start'} ${target.workoutName}`;
	});
</script>

{#each navLinks as link (link.href)}
	{const isMarked = $derived(link.href === '/setups' && isProposalWaiting?.())}
	{const isCurrent = $derived(isCurrentLink(link.href, current, () => page.url.pathname))}
	{#if link.isStart}
		<a
			class="start"
			href={resolve((start?.target ? link.href : '/') as '/')}
			aria-label={startName}
			aria-current={isCurrent ? 'page' : undefined}
			onclick={(event) => start?.press(event, current)}
		>
			<span class="icon"><Icon name={link.icon} /></span>
			<span class={{ 'visually-hidden': iconsOnly }}>
				<span class="short">{link.label}</span>
				<span class="full">{startName}</span>
			</span>
		</a>
	{:else}
		<a href={resolve(link.href as '/')} aria-current={isCurrent ? 'page' : undefined}>
			<span class="icon">
				<Icon name={link.icon} />
				{#if isMarked}<span class="waiting-dot"></span>{/if}
			</span>
			<span class={{ 'visually-hidden': iconsOnly }}>{link.label}</span>
			{#if isMarked}<span class="visually-hidden">(a change is waiting)</span>{/if}
		</a>
	{/if}
{/each}

<style>
	.icon {
		position: relative;
		display: flex;
	}

	/* The sidebar shows these the other way round. */
	.full {
		display: none;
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
