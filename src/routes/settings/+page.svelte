<script lang="ts">
	import { enhance } from '$app/forms';
	import AppearanceSwitch from '#lib/ui/AppearanceSwitch.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import Message, { type Shown } from '#lib/ui/Message.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Switch from '#lib/ui/Switch.svelte';
	import Version from '#lib/ui/Version.svelte';
	import { WEIGHT_UNITS } from '#lib/weight.ts';
	import BackToSetup from '../setups/BackToSetup.svelte';

	let { data } = $props();

	let weightUnitForm: HTMLFormElement;
	let weightUnit = $derived(data.weightUnit);
	let message = $state.raw<Shown | null>(null);

	/** Such as "Claude and 2 keys". Empty when nothing can get into the account. */
	let connections = $derived.by(() => {
		const { connectedApps, keyCount } = data;
		const keys = keyCount === 1 ? '1 key' : `${keyCount} keys`;
		return new Intl.ListFormat('en-GB').format(keyCount ? [...connectedApps, keys] : connectedApps);
	});

	const [kg, lb] = WEIGHT_UNITS.map((unit) => ({ value: unit, label: unit }));

	const saveWeightUnit = enhance(() => {
		message = null;
		return async ({ result, update }) => {
			if (result.type === 'success' || result.type === 'redirect') {
				return update({ reset: false });
			}
			weightUnit = data.weightUnit;
			message = {
				text: "The weight unit wasn't saved. Check your connection, then try again.",
				problem: true
			};
		};
	});
</script>

<svelte:head>
	<title>Settings - Ironaut</title>
</svelte:head>

<PageHeader title="Settings">
	{#snippet back()}
		<BackToSetup />
	{/snippet}
</PageHeader>

<Card>
	<section>
		<h2>Weight unit</h2>
		<form method="POST" action="?/weightUnit" bind:this={weightUnitForm} {@attach saveWeightUnit}>
			<Switch
				label="Weight unit"
				name="weightUnit"
				options={[kg, lb]}
				bind:value={weightUnit}
				onchange={() => weightUnitForm.requestSubmit()}
			/>
		</form>
	</section>
</Card>

<Card>
	<section>
		<h2>Appearance</h2>
		<AppearanceSwitch />
	</section>
</Card>

<Card rows>
	<ListRow title="Equipment" href="/settings/equipment" />
	<ListRow
		title="Import from Strong"
		detail="Bring your workouts with you"
		href="/settings/import"
	/>
	{#if data.isAdmin}
		<ListRow title="People" detail="Invite and remove people" href="/settings/people" />
	{/if}
	<ListRow title="Change password" href="/settings/password" />
	<ListRow
		title="Two-factor sign-in"
		detail={data.twoFactorOn ? 'On' : 'Off'}
		href="/settings/two-factor"
	/>
	<ListRow
		title="Connections"
		detail={connections || 'Nothing is connected'}
		href="/settings/connections"
	/>
</Card>

<!-- A full page load, so that nothing of theirs stays in the browser's memory. -->
<form class="sign-out" method="POST" action="?/signOutEverywhere">
	<Button type="submit" variant="outlined">Sign out of all devices</Button>
</form>

<Card rows>
	<ListRow title="Clear data" href="/settings/clear-data" />
</Card>

<Version />

<Message {message} ondismiss={() => (message = null)} />

<style>
	section {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	.sign-out {
		display: grid;
	}
</style>
