<!-- Text to copy as it is, such as a key or a command, with a button that copies it. -->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import { Copying } from '../two-factor/copying.svelte.ts';
	import CopyIcon from '../two-factor/CopyIcon.svelte';

	interface Props {
		/** What the text is. Screen readers always get it. */
		label: string;
		/** For when nothing above says what the text is. */
		showLabel?: boolean;
		text: string;
		/** What the button says. */
		copyLabel: string;
		/** `filled` makes it the screen's main button. */
		variant?: 'filled' | 'soft';
	}

	let { label, showLabel = false, text, copyLabel, variant = 'soft' }: Props = $props();

	const uid = $props.id();
	const copying = new Copying();
	let code: HTMLElement;
</script>

<div class="copy">
	<div class={['label', { 'visually-hidden': !showLabel }]} id="{uid}-label">{label}</div>
	<pre aria-labelledby="{uid}-label"><code bind:this={code}>{text}</code></pre>
	<Button {variant} size="large" onclick={() => copying.copy(text, code)}>
		<CopyIcon />{copyLabel}
	</Button>
	<!-- Always here, because screen readers only announce changes to a region they know about. -->
	<span role="status">{copying.status}</span>
</div>

<style>
	.copy {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
	}

	.label {
		margin-bottom: calc(var(--space-1-5) - var(--space-3));
		font-size: var(--text-label);
		font-weight: 600;
	}

	/* Wrapped, so that all of it can be seen on a phone. Copying doesn't add the line breaks. */
	pre {
		min-height: var(--height-button);
		margin: 0;
		padding: var(--space-3) var(--space-3-5);
		border: 1.5px solid var(--color-field);
		border-radius: var(--radius-input);
		background: var(--color-card);
		font:
			0.8125rem/1.5 ui-monospace,
			Menlo,
			monospace;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	code {
		font: inherit;
	}

	span {
		font-size: var(--text-label);
		font-weight: 600;
		text-align: center;
	}

	span:empty {
		position: absolute;
	}
</style>
