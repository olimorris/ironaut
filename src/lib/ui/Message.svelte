<!--
	One message at the foot of the screen. With an undo it goes by itself after 8
	seconds, but not while it has the focus. Without one it stays until it's dismissed.
-->
<script lang="ts" module>
	export interface Shown {
		text: string;
		undo?: () => unknown;
		/** Something went wrong, so it stays even though it can be undone. */
		problem?: boolean;
	}
</script>

<script lang="ts">
	import Icon from './Icon.svelte';

	/** A new `message` object gets its own 8 seconds, even if it says the same. */
	let { message, ondismiss }: { message: Shown | null; ondismiss: () => void } = $props();

	/** How long it stays, in milliseconds. */
	const STAYS = 8000;

	let place: HTMLElement;
	let undoing = $state(false);
	let goes = $derived(message?.undo !== undefined && !message.problem);

	$effect(() => {
		if (!message || !goes || undoing) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const stop = () => clearTimeout(timer);
		const start = () => {
			stop();
			timer = setTimeout(ondismiss, STAYS);
		};
		if (!place.contains(document.activeElement)) start();
		place.addEventListener('focusin', stop);
		place.addEventListener('focusout', start);
		return () => {
			stop();
			place.removeEventListener('focusin', stop);
			place.removeEventListener('focusout', start);
		};
	});

	async function undo() {
		undoing = true;
		try {
			await message?.undo?.();
		} finally {
			undoing = false;
		}
	}
</script>

<!-- Always here, because screen readers only announce changes to a region they know about. -->
<div class="place" role="status" bind:this={place}>
	{#if message}
		<div class="message">
			<span>{message.text}</span>
			{#if message.undo}
				<button type="button" class="undo" disabled={undoing} onclick={undo}>Undo</button>
			{/if}
			{#if !goes}
				<button type="button" class="dismiss" aria-label="Dismiss" onclick={ondismiss}>
					<Icon name="close" size={22} />
				</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.place {
		position: fixed;
		right: calc(var(--space-3) + var(--room-right));
		bottom: calc(var(--space-5) + var(--room-bottom));
		left: calc(var(--space-3) + var(--room-left));
		z-index: 3;
	}

	.message {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--height-button);
		padding: var(--space-1) var(--space-1-5) var(--space-1) 18px;
		border-radius: var(--radius-message);
		background: var(--color-toast);
		box-shadow: var(--shadow-toast);
		color: var(--color-ontoast);
		font-weight: 500;
	}

	span {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	button {
		min-width: var(--tap);
		min-height: var(--tap);
		padding: 0;
		border: 0;
		border-radius: var(--radius-input-small);
		background: transparent;
		color: inherit;
	}

	/* The usual outline can't be seen on this background. */
	button:focus-visible {
		outline-color: var(--color-toastmain);
		outline-offset: -3px;
	}

	.undo {
		min-width: 4rem;
		color: var(--color-toastmain);
		font-weight: 700;
	}

	.dismiss {
		display: grid;
		place-items: center;
	}

	/* On a folding phone, what's under the message can be scrolled out from under it. */
	:global(:root[data-layout]:has([role='status'] > .message)) {
		--room-message: 7rem;
	}

	/* Over the right-hand pane, clear of the fold. */
	:global(:root[data-layout='split']) .place {
		left: calc(50vw + var(--space-3));
	}

	@media (min-width: 768px) {
		:global(:where(:root:not([data-layout='split']))) .place {
			right: auto;
			left: 50%;
			width: 23.75rem;
			translate: -50%;
		}
	}
</style>
