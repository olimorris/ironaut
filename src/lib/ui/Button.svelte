<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageRouteId } from '$app/types';
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes, HTMLButtonAttributes } from 'svelte/elements';
	import Icon from './Icon.svelte';

	type Look =
		| {
				/**
				 * `filled` is the coral main button, and a screen has one. `delete` is outlined, and comes
				 * with its bin. When a button isn't available, say why near it.
				 */
				variant?: 'filled' | 'soft' | 'outlined' | 'delete';
				/** `large` is as tall as an input, for the button that finishes a screen. */
				size?: 'regular' | 'large';
				label?: never;
		  }
		| {
				/** An icon on its own, so `label` names it for screen readers. */
				variant: 'round';
				label: string;
				size?: never;
		  };

	type Props = Look &
		HTMLAttributes<HTMLElement> & {
			/** With an `href` it's a link, otherwise a button. */
			href?: PageRouteId;
			/** Put after a link's address, such as `?exercise=squat`. */
			query?: string;
			type?: HTMLButtonAttributes['type'];
			/** The ID of the form a button outside it sends. */
			form?: string;
			disabled?: boolean;
			children: Snippet;
		};

	let {
		variant = 'filled',
		size = 'regular',
		label,
		href,
		query = '',
		type = 'button',
		disabled,
		class: extra,
		children,
		...rest
	}: Props = $props();

	let classes = $derived(['button', variant, size, extra]);
</script>

{#snippet content()}
	{#if variant === 'delete'}<Icon name="bin" size={20} />{/if}
	{@render children()}
{/snippet}

{#if href !== undefined}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
	<a aria-label={label} {...rest} href={resolve(href as '/') + query} class={classes}>
		{@render content()}
	</a>
{:else}
	<button aria-label={label} {...rest} {type} {disabled} class={classes}>
		{@render content()}
	</button>
{/if}

<style>
	.button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		min-width: var(--tap);
		min-height: var(--tap);
		padding: var(--space-1) var(--space-4);
		border: 1.5px solid transparent;
		border-radius: var(--radius-button-short);
		font-size: var(--text-body);
		font-weight: 700;
		text-align: center;
		text-decoration: none;
		cursor: pointer;
	}

	.large {
		min-height: var(--height-button);
		border-radius: var(--radius-button);
		font-size: var(--text-button);
	}

	.filled {
		background: var(--color-action);
		color: var(--color-onaction);
	}

	.soft {
		background: var(--color-tint);
		color: var(--color-main);
	}

	.outlined {
		border-color: var(--color-field);
		background: transparent;
		color: var(--color-text);
	}

	.delete {
		border-color: var(--color-danger);
		background: transparent;
		color: var(--color-danger);
	}

	.round {
		flex: none;
		width: var(--tap);
		height: var(--tap);
		padding: 0;
		border: 0;
		border-radius: var(--radius-round);
		background: transparent;
		color: var(--color-main);
	}

	.button:disabled {
		border-color: transparent;
		background: var(--color-track);
		color: var(--color-quiet);
		cursor: default;
	}

	.round:disabled {
		background: transparent;
	}
</style>
