<script lang="ts">
	import Card from '#lib/ui/Card.svelte';
	import Screen from '../Screen.svelte';
	import ProofForm from '../ProofForm.svelte';
	import RecoveryCodes from '../RecoveryCodes.svelte';

	let { form } = $props();
</script>

<svelte:head>
	<title>New recovery codes - Ironaut</title>
</svelte:head>

<Screen
	title="New recovery codes"
	back={{ href: '/settings/two-factor', label: 'Back to two-factor sign-in' }}
>
	{#if form?.recoveryCodes}
		<Card><p>Your old recovery codes no longer work.</p></Card>
		<RecoveryCodes codes={form.recoveryCodes} />
	{:else}
		<Card><p>This makes a new set. None of your old recovery codes will work after it.</p></Card>
		<Card>
			<ProofForm submit="Make new codes" problems={form?.problems} />
		</Card>
	{/if}
</Screen>
