<script lang="ts">
	import { flushSync } from 'svelte';
	import Card from '#lib/ui/Card.svelte';
	import Button from '#lib/ui/Button.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import Made from '../Made.svelte';
	import Screen from '../Screen.svelte';
	import { sendForm } from '../send-form.ts';

	let { data, form } = $props();

	/** The app shown when the page was left. Browsers can bring a page back as it was. */
	let leftAppId = $state<string>();
	let made = $derived(form?.made?.id === leftAppId ? undefined : form?.made);
	let failed = $derived(form?.problems && form);

	// A second press would add a second app, and only the last secret is shown.
	let isSending = $state(false);
	let wasLost = $state(false);

	const send = sendForm({
		onsend() {
			isSending = true;
			wasLost = false;
		},
		onend(outcome) {
			isSending = false;
			wasLost = outcome.wasLost;
		}
	});
</script>

<svelte:head>
	<title>{made ? 'Your new app' : 'Add another app'} - Ironaut</title>
</svelte:head>

<svelte:window onpagehide={() => flushSync(() => (leftAppId = form?.made?.id))} />

{#if made}
	<Made app={made} mcpAddress={data.mcpAddress ?? ''} />
{:else}
	<Screen
		title="Add another app"
		back={{ href: '/settings/connections', label: 'Back to connections' }}
	>
		<Card>
			<p class="quiet">
				For an app that isn't built in, connects to MCP servers with OAuth, and lets you type in a
				client ID and secret. What it reads is sent to the company that runs it.
			</p>
		</Card>
		<Card>
			{#if data.mcpAddress}
				<form method="POST" action="?/addApp" {@attach send}>
					<TextField
						variant="form"
						label="Name"
						hint="Shown when it asks to connect, and in Connections"
						name="name"
						value={failed?.name}
						maxlength={data.maxNameLength}
						autocomplete="off"
						error={failed?.problems.name}
						required
					/>
					<TextField
						variant="form"
						label="Redirect address (optional)"
						hint="Copy it from the app. If the app only shows it after you enter an ID, leave this blank for now"
						name="redirectUri"
						value={failed?.redirectUri}
						inputmode="url"
						autocomplete="off"
						autocapitalize="none"
						spellcheck="false"
						error={failed?.problems.redirectUri}
					/>
					{#if wasLost}
						<WarningBox title="Couldn't reach Ironaut" role="alert">
							Check your connection, then look in Connections before you try again. The app may have
							been added.
						</WarningBox>
					{/if}
					<Button type="submit" size="large" disabled={isSending}>Add app</Button>
				</form>
			{:else}
				<p>
					Connecting apps is off, because <code>ORIGIN</code> isn't set on the server. Whoever runs this
					Ironaut can turn it on.
				</p>
			{/if}
		</Card>
	</Screen>
{/if}

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: var(--gap-sections);
	}
</style>
