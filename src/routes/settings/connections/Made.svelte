<!-- An app that's just been added: its secret, shown once, and what else to enter in it. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Card from '#lib/ui/Card.svelte';
	import Button from '#lib/ui/Button.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import CopyText from './CopyText.svelte';
	import Screen from './Screen.svelte';

	interface Props {
		app: { id: string; name: string; secret: string; needsAddress: boolean };
		/** Ironaut's own address, for the app to connect to. */
		mcpAddress: string;
	}

	let { app, mcpAddress }: Props = $props();

	/** The form that had the focus has gone, and the page may be scrolled down to where it was. */
	function start(node: HTMLElement) {
		node.focus({ preventScroll: true });
		scrollTo(0, 0);
	}
</script>

<Screen title="Your new app" back={{ href: '/settings/connections', label: 'Back to connections' }}>
	<Card>
		<div class="warning" tabindex="-1" {@attach start}>
			<WarningBox title="Copy the secret now, because it's only shown once">
				Paste it into {app.name}. If you lose it, remove the app and add it again.
			</WarningBox>
		</div>
	</Card>
	<Card>
		<section>
			<h2>{app.name}</h2>
			<CopyText
				label="Secret"
				showLabel
				text={app.secret}
				copyLabel="Copy secret"
				variant="filled"
			/>
			<CopyText label="ID" showLabel text={app.id} copyLabel="Copy ID" />
			<CopyText label="Ironaut's address" showLabel text={mcpAddress} copyLabel="Copy address" />
		</section>
	</Card>
	<Card>
		<section>
			<h2>What's next</h2>
			{#if app.needsAddress}
				<p>
					Enter these in {app.name}. When it shows its redirect address,
					<a href={resolve('/settings/connections/apps/[id]', { id: app.id })}>
						add the address here
					</a>. It can't connect until you do.
				</p>
			{:else}
				<p>Enter these in {app.name}, then connect from there.</p>
			{/if}
		</section>
	</Card>
	<Button variant="outlined" size="large" href="/settings/connections">Done</Button>
</Screen>

<style>
	.warning {
		border-radius: var(--radius-tile);
	}

	h2 {
		overflow-wrap: anywhere;
	}

	/* A link in a sentence is only as tall as its line, so it's padded to be easy to tap. */
	p a {
		position: relative;
		padding-block: 0.875rem;
		white-space: nowrap;
	}
</style>
