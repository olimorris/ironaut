<!-- A new invite link, with a button that copies it. -->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';

	let { link }: { link: string } = $props();

	const uid = $props.id();

	/** How the last copy went, and which link it copied. It says nothing about a newer link. */
	let lastCopy = $state<{ link: string; result: string }>();
	let status = $derived(lastCopy?.link === link ? lastCopy.result : '');
	let code: HTMLElement;

	async function copyLink() {
		const copied = link;
		try {
			await navigator.clipboard.writeText(copied);
			lastCopy = { link: copied, result: 'Copied.' };
		} catch {
			// Browsers can refuse, and only offer this over HTTPS.
			getSelection()?.selectAllChildren(code);
			lastCopy = {
				link: copied,
				result: "Your browser didn't allow copying. The link is selected, so copy it yourself."
			};
		}
	}
</script>

<div class="copy">
	<div class="visually-hidden" id="{uid}-label">Invite link</div>
	<pre aria-labelledby="{uid}-label"><code bind:this={code}>{link}</code></pre>
	<Button size="large" onclick={copyLink}>Copy link</Button>
	<!-- Always here, because screen readers only announce changes to a region they know about. -->
	<span role="status">{status}</span>
</div>

<style>
	.copy {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
	}

	/* Wrapped, so that all of it can be seen on a phone. Copying doesn't add the line breaks. */
	pre {
		margin: 0;
		padding: var(--space-3) var(--space-3-5);
		border: 1.5px solid var(--color-field);
		border-radius: var(--radius-input);
		font:
			var(--text-second) / 1.5 ui-monospace,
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
