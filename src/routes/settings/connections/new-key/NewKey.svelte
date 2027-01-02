<!-- A new key, shown once, with how to set it up. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import Card from '#lib/ui/Card.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Switch from '#lib/ui/Switch.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import CopyText from '../CopyText.svelte';
	import Screen from '../Screen.svelte';
	import { agentSetup } from './agent-setup.ts';

	interface Props {
		name: string;
		token: string;
		canPropose: boolean;
		/** Undefined when the server hasn't been told its own address. */
		mcpAddress?: string;
		/** The address the server was asked at. Behind a proxy it can be wrong. */
		requestOrigin: string;
	}

	let { name, token, canPropose, mcpAddress, requestOrigin }: Props = $props();

	let browserOrigin = $state<string>();
	onMount(() => {
		browserOrigin = location.origin;
	});

	let address = $derived(mcpAddress ?? `${browserOrigin ?? requestOrigin}/mcp`);
	let setup = $derived(agentSetup(address, token));
	let tool = $state<'claude-code' | 'codex' | 'other'>('claude-code');

	/** The form that had the focus has gone, and the page may be scrolled down to where it was. */
	function focusFromTop(node: HTMLElement) {
		node.focus({ preventScroll: true });
		scrollTo(0, 0);
	}
</script>

<Screen title="Your new key" back={{ href: '/settings/connections', label: 'Back to connections' }}>
	<Card>
		<div class="warning" tabindex="-1" {@attach focusFromTop}>
			<WarningBox title="Copy it now, because it's only shown once">
				Until you revoke it, anyone who has it can read your setup, workout history, equipment and
				exercises{canPropose
					? ', suggest changes to your setup, and add exercises and log workouts straight away'
					: ''}.
			</WarningBox>
		</div>
	</Card>
	<Card>
		<section>
			<h2>{name}</h2>
			<CopyText label="Key" text={token} copyLabel="Copy key" variant="filled" />
		</section>
	</Card>
	<Card>
		<section>
			<h2>Set it up</h2>
			<Switch
				label="Set it up in"
				options={[
					{ value: 'claude-code', label: 'Claude Code' },
					{ value: 'codex', label: 'Codex' },
					{ value: 'other', label: 'Other' }
				]}
				bind:value={tool}
			/>
			<!-- All three are always here, so that each keeps saying what was copied. -->
			<div class="tool" hidden={tool !== 'claude-code'}>
				<p class="quiet">Run this once, in a terminal. It works in every project.</p>
				<CopyText label="Command" text={setup.claudeCode} copyLabel="Copy command" />
			</div>
			<div class="tool" hidden={tool !== 'codex'}>
				<p class="quiet">
					Run this in a terminal. Codex reads the key from <code>IRONAUT_KEY</code> each time it runs,
					so add the first line to your shell's startup file too.
				</p>
				<CopyText label="Commands" text={setup.codex} copyLabel="Copy commands" />
				<p class="quiet">
					Or set <code>IRONAUT_KEY</code> and add this to <code>~/.codex/config.toml</code> yourself.
				</p>
				<CopyText label="Config" text={setup.codexConfig} copyLabel="Copy config" />
			</div>
			<div class="tool" hidden={tool !== 'other'}>
				<p class="quiet">
					For any tool that can use an MCP server over HTTP. Give it this address, and have it send
					this header with every request.
				</p>
				<CopyText label="Address" showLabel text={address} copyLabel="Copy address" />
				<CopyText label="Header" showLabel text={setup.header} copyLabel="Copy header" />
			</div>
		</section>
	</Card>
	<Button variant="outlined" size="large" href="/settings/connections">Done</Button>
</Screen>

<style>
	.warning {
		border-radius: var(--radius-tile);
	}

	.tool {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	.tool[hidden] {
		display: none;
	}
</style>
