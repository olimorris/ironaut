<script lang="ts">
	import { enhance } from '$app/forms';
	import Button from '#lib/ui/Button.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import TextField from '#lib/ui/TextField.svelte';

	let { form } = $props();
</script>

<svelte:head>
	<title>Sign in - Ironaut</title>
</svelte:head>

<PageHeader title="Sign in" />

<form method="POST" {@attach enhance()}>
	<TextField
		variant="form"
		label="Email or username"
		name="login"
		value={form?.login ?? ''}
		autocomplete="username"
		autocapitalize="none"
		spellcheck="false"
		required
	/>
	<TextField
		variant="form"
		label="Password"
		name="password"
		type="password"
		autocomplete="current-password"
		error={form?.error}
		required
	/>
	<Button type="submit" size="large">Sign in</Button>
</form>
