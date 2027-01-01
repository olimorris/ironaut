<!-- Draws the offer to save a finished workout to the setup. `OfferScreen` says what it shows. -->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { connection } from '#lib/offline/connection.svelte.ts';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import { onWorkoutStorageChange } from '#lib/workout/storage.ts';
	import { OfferScreen } from './offer-screen.svelte.ts';

	let { id }: { id: string | null } = $props();

	const screen = new OfferScreen(untrack(() => id));

	onMount(() => {
		// An offline page would otherwise open again when the connection returns.
		connection.keepPageOpen = true;
		screen.readDevice();
		const stopListening = onWorkoutStorageChange(() => screen.readDevice());
		return () => {
			stopListening();
			connection.keepPageOpen = false;
		};
	});

	let hasOffer = $derived(screen.offer !== undefined);
	$effect(() => {
		if (hasOffer && !connection.isOffline) untrack(() => screen.readServer());
	});

	function save(event: SubmitEvent) {
		event.preventDefault();
		void screen.save();
	}
</script>

<svelte:head>
	<title>Save to your setup - Ironaut</title>
</svelte:head>

{#if screen.isRead}
	<PageHeader title={screen.title} />
	{#if screen.offer}
		<p>Your workout is in History, whether or not you save this.</p>
		<Card as="section">
			<ul>
				{#each screen.lines as line, index (index)}
					<li>{line}</li>
				{/each}
			</ul>
		</Card>

		<form onsubmit={save} novalidate>
			{#if screen.isNew}
				<TextField
					variant="form"
					label="Name"
					autocomplete="off"
					error={screen.nameProblem ?? undefined}
					bind:value={() => screen.name, (text) => screen.typeName(text)}
				/>
			{/if}
			{#if screen.isOffline}
				<p class="quiet">
					Saving needs a connection. This stays on this device until you save it or say no. You'll
					find it on Workouts.
				</p>
			{/if}
			{#if screen.isFormatUnreadable}
				<WarningBox
					title="Your setup can't be edited, because this version of Ironaut can't read its format."
				/>
			{/if}
			{#if screen.whyOutOfDate}
				<WarningBox title={screen.whyOutOfDate} />
			{:else if screen.hasWaitingProposal}
				<WarningBox title="A change is waiting for you on Setup">
					It can't be accepted after you save.
				</WarningBox>
			{/if}
			<!-- Always here, because screen readers only announce changes to an alert they know about. -->
			<div class="problem" role="alert">
				{#if screen.problem}<WarningBox title={screen.problem} />{/if}
			</div>
			{#if screen.problem && !screen.isOffline}
				<Button variant="outlined" size="large" onclick={() => screen.readServer()}>
					Try again
				</Button>
			{/if}
			{#if !screen.whyOutOfDate}
				<Button size="large" type="submit" disabled={!screen.canSave}>
					{screen.isNew ? 'Save workout' : 'Update workout'}
				</Button>
			{/if}
			<Button
				variant="outlined"
				size="large"
				disabled={screen.isSaving}
				onclick={() => screen.dismiss()}
			>
				{#if screen.whyOutOfDate}Dismiss{:else}{screen.isNew ? "Don't save" : "Don't update"}{/if}
			</Button>
			<Button variant="soft" size="large" href="/workouts">Decide later</Button>
		</form>
	{:else}
		<p>This has been saved or dismissed, or it's on another device.</p>
		<Button size="large" href="/workouts">Go to Workouts</Button>
	{/if}
{/if}

<style>
	p {
		margin: 0;
	}

	.quiet {
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	ul {
		margin: 0;
		padding-left: var(--space-4);
		overflow-wrap: anywhere;
	}

	form {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.problem:empty {
		position: absolute;
	}
</style>
