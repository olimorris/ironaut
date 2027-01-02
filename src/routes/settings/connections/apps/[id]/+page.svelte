<script lang="ts">
	import Card from '#lib/ui/Card.svelte';
	import Button from '#lib/ui/Button.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import CopyText from '../../CopyText.svelte';
	import Screen from '../../Screen.svelte';
	import { sendForm } from '../../send-form.ts';

	let { data, form } = $props();

	let wasLost = $state(false);

	const send = sendForm({
		reset: false,
		onsend: () => (wasLost = false),
		onend: (outcome) => (wasLost = outcome.wasLost)
	});
</script>

<svelte:head>
	<title>{data.app.name} - Ironaut</title>
</svelte:head>

<Screen
	title={data.app.name}
	back={{ href: '/settings/connections', label: 'Back to connections' }}
>
	<Card>
		<section>
			<CopyText label="ID" showLabel text={data.app.id} copyLabel="Copy ID" />
			{#if data.mcpAddress}
				<CopyText
					label="Ironaut's address"
					showLabel
					text={data.mcpAddress}
					copyLabel="Copy address"
				/>
			{/if}
			<p class="quiet">
				The secret was only shown when you added the app. If you've lost it, remove the app and add
				it again.
			</p>
		</section>
	</Card>
	<Card>
		<form method="POST" action="?/saveAddress" {@attach send}>
			<TextField
				variant="form"
				label="Redirect address"
				hint="Copy it from the app. It has to match exactly"
				name="redirectUri"
				value={form?.redirectUri ?? data.app.redirectUri ?? ''}
				inputmode="url"
				autocomplete="off"
				autocapitalize="none"
				spellcheck="false"
				error={form?.problem}
				required
			/>
			{#if wasLost}
				<WarningBox title="The address hasn't been saved" role="alert">
					Check your connection, then try again.
				</WarningBox>
			{/if}
			<Button type="submit" size="large">Save address</Button>
			<p role="status">
				{form?.saved && !wasLost ? `Saved. Now connect from ${data.app.name}.` : ''}
			</p>
		</form>
	</Card>
</Screen>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}
</style>
