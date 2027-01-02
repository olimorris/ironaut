<script lang="ts">
	import Card from '#lib/ui/Card.svelte';
	import Screen from '../Screen.svelte';
	import ProofForm from '../ProofForm.svelte';

	let { form } = $props();
</script>

<svelte:head>
	<title>Turn off two-factor sign-in - Ironaut</title>
</svelte:head>

<Screen
	title="Turn off two-factor"
	back={{ href: '/settings/two-factor', label: 'Back to two-factor sign-in' }}
>
	<Card>
		<p>Signing in will need only your password. Your key and recovery codes are deleted.</p>
	</Card>
	<Card>
		<ProofForm submit="Turn off" variant="delete" problems={form?.problems} />
	</Card>
</Screen>
