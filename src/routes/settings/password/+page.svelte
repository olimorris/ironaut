<script lang="ts">
	import { enhance } from '$app/forms';
	import Card from '#lib/ui/Card.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import TextField from '#lib/ui/TextField.svelte';

	let { form } = $props();

	const uid = $props.id();
</script>

<svelte:head>
	<title>Change password - Ironaut</title>
</svelte:head>

<PageHeader title="Change password">
	{#snippet back()}
		<Button variant="round" href="/settings" label="Back to settings">
			<Icon name="left" size={22} />
		</Button>
	{/snippet}
</PageHeader>

<Card>
	<form method="POST" {@attach enhance()}>
		<TextField
			variant="form"
			label="Current password"
			name="currentPassword"
			type="password"
			autocomplete="current-password"
			error={form?.problems.currentPassword}
			required
		/>
		<TextField
			variant="form"
			label="New password"
			hint="At least 15 characters. A few random words work well."
			name="newPassword"
			type="password"
			autocomplete="new-password"
			minlength={15}
			error={form?.problems.newPassword}
			required
		/>
		<p id="{uid}-ends">
			This device stays signed in. Your other devices are signed out. Connected apps are
			disconnected and your keys stop working, so you have to connect the apps again and make new
			keys. Apps you added yourself are removed, so you have to add those again before connecting
			them.
		</p>
		<Button type="submit" size="large" aria-describedby="{uid}-ends">Change password</Button>
	</form>
</Card>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	p {
		margin: 0;
		color: var(--color-quiet);
	}
</style>
