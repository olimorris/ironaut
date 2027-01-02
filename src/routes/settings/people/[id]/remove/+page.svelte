<script lang="ts">
	import { enhance } from '$app/forms';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import Message, { type Shown } from '#lib/ui/Message.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import { recordRemoved } from '../../just-removed.ts';

	let { data } = $props();

	let message = $state.raw<Shown | null>(null);

	const remove = enhance(() => {
		message = null;
		return async ({ result, update }) => {
			// Only an error from the server has a status.
			if (result.type === 'error' && result.status === undefined) {
				message = {
					text: `Couldn't reach Ironaut, so ${data.username} may not have been removed. Check your connection, then try again.`,
					problem: true
				};
				return;
			}
			if (result.type === 'redirect' && result.location === '/settings/people') {
				recordRemoved(data.username);
			}
			await update();
		};
	});
</script>

<svelte:head>
	<title>Remove {data.username}? - Ironaut</title>
</svelte:head>

<PageHeader title="Remove {data.username}?">
	{#snippet back()}
		<Button variant="round" href="/settings/people" label="Back to people">
			<Icon name="left" size={22} />
		</Button>
	{/snippet}
</PageHeader>

<Card as="section">
	<h2>What's deleted</h2>
	<ul>
		<li>Their account. They're signed out on every device</li>
		<li>Every workout and set they've recorded</li>
		<li>Their setup, its earlier versions and any proposed changes to it</li>
		<li>Their equipment, the exercises they added and their settings</li>
	</ul>
</Card>

<Card>
	<WarningBox title="You can't undo this">
		Backups that Ironaut has already taken still have their data.
	</WarningBox>

	<form method="POST" {@attach remove}>
		<Button variant="outlined" size="large" href="/settings/people">Keep {data.username}</Button>
		<Button type="submit" variant="delete" size="large">Remove {data.username}</Button>
	</form>
</Card>

<Message {message} ondismiss={() => (message = null)} />

<style>
	ul {
		display: grid;
		gap: var(--space-2);
		margin: var(--space-3) 0 0;
		padding-left: var(--space-5);
	}

	/* Side by side when both names fit. */
	form {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-4);
	}

	form :global(.button) {
		flex: 1 1 auto;
		max-width: 100%;
		overflow-wrap: anywhere;
	}
</style>
