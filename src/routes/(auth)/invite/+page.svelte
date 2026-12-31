<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import Button from '#lib/ui/Button.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';

	let { data, form } = $props();

	const refusals = {
		used: 'This invite link has already been used. Each link works once.',
		expired: 'This invite link has expired.',
		cancelled: 'This invite link was cancelled.',
		unknown: "This invite link isn't valid. Check that you have the whole link."
	};

	// Both can change between opening the page and sending the form.
	let linkState = $derived(form?.state ?? data.state);
	let signedInAs = $derived(form?.signedInAs ?? data.signedInAs);

	// With `no-referrer`, a browser sends a plain form post with the origin "null", which SvelteKit
	// refuses. Only a post sent by script gets through, so the button waits for the script.
	let ready = $state(false);
	onMount(() => {
		ready = true;
	});

	let unreachable = $state(false);

	const join = enhance(({ formElement }) => {
		unreachable = false;
		return async ({ result, update }) => {
			// Only an error from the server has a status. Without one, what was typed stays.
			if (result.type === 'error' && result.status === undefined) {
				unreachable = true;
				return;
			}
			await update();
			// Screen readers then read the error, even when it's the same as the last one.
			formElement.querySelector<HTMLElement>('[aria-invalid]')?.focus();
		};
	});
</script>

<svelte:head>
	<title>Join Ironaut</title>
</svelte:head>

<PageHeader title="Join Ironaut" />

<!-- Always here, so that screen readers announce a link that stops working. -->
<div role="alert">
	{#if linkState !== 'open'}
		<WarningBox title={refusals[linkState]}>
			{#if linkState !== 'unknown'}
				Ask the person who sent it for a new one.
			{/if}
		</WarningBox>
	{:else if signedInAs}
		<p>
			You're already signed in as {signedInAs}. This link is for someone who doesn't have an account
			yet, and opening it hasn't used it up.
		</p>
	{:else if unreachable}
		<WarningBox title="Couldn't reach Ironaut">Check your connection, then try again.</WarningBox>
	{/if}
</div>

{#if signedInAs}
	<Button variant="soft" size="large" href="/">Go to Ironaut</Button>
{:else if linkState !== 'open'}
	<Button variant="soft" size="large" href="/(auth)/sign-in">Go to sign in</Button>
{:else}
	<p>Create your account. You're signed in as soon as you have.</p>
	<noscript><p>Turn on JavaScript to create your account.</p></noscript>

	<form method="POST" {@attach join}>
		<TextField
			variant="form"
			label="Username"
			name="username"
			value={form?.username ?? ''}
			autocomplete="username"
			autocapitalize="none"
			spellcheck="false"
			error={form?.problems?.username}
			required
		/>
		<TextField
			variant="form"
			label="Email (optional)"
			hint="Another way to sign in."
			name="email"
			type="email"
			value={form?.email ?? ''}
			autocomplete="email"
			error={form?.problems?.email}
		/>
		<TextField
			variant="form"
			label="Password"
			hint="At least 15 characters. A few random words work well."
			name="password"
			type="password"
			autocomplete="new-password"
			minlength={15}
			error={form?.problems?.password}
			required
		/>
		<Button type="submit" size="large" disabled={!ready}>Create account</Button>
	</form>
{/if}

<style>
	p {
		margin: 0;
		color: var(--color-quiet);
		overflow-wrap: anywhere;
	}

	[role='alert']:not(:has(*)) {
		display: none;
	}
</style>
