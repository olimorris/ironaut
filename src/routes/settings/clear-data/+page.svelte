<!-- Deletes the person's workouts, or all their training data, and keeps their account. -->
<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import type { WhatToClear } from '#lib/server/training-data/clear.ts';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import Message, { type Shown } from '#lib/ui/Message.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Switch from '#lib/ui/Switch.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import { count } from '../import/describe.ts';
	import { CHOICES, CONFIRMATION_WORD, isConfirmationWord } from './confirmation.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	/** Nothing until the person chooses, every time. */
	let choice = $state<WhatToClear>();
	let typed = $state('');
	let isSending = $state(false);
	let message = $state.raw<Shown | null>(null);

	let counts = $derived(data.counts);
	const BUTTON_TEXT = {
		onlyWorkouts: 'Clear workouts',
		allTrainingData: 'Clear all training data'
	};

	const clear = enhance(() => {
		message = null;
		isSending = true;
		return async ({ result, update }) => {
			isSending = false;
			// Only an error from the server has a status.
			if (result.type === 'error' && result.status === undefined) {
				message = {
					text: "Couldn't reach Ironaut, so your data may not have been cleared. Check your connection, then try again.",
					problem: true
				};
				return;
			}
			await update({ reset: false });
			if (result.type !== 'success') return;
			choice = undefined;
			typed = '';
			await tick();
			window.scrollTo(0, 0);
		};
	});
</script>

<svelte:head>
	<title>Clear data - Ironaut</title>
</svelte:head>

<PageHeader title="Clear data">
	{#snippet back()}
		<Button variant="round" href="/settings" label="Back to settings">
			<Icon name="left" size={22} />
		</Button>
	{/snippet}
</PageHeader>

<!-- The outer box is always here, because screen readers only announce changes to a region they know about. -->
<div class="result" role="status">
	{#if form?.cleared && !choice}
		<Card>
			{#if form.cleared === 'onlyWorkouts'}
				<strong>Your workouts were cleared.</strong>
			{:else}
				<strong>All your training data was cleared.</strong> You have the default setup and equipment
				again.
			{/if}
		</Card>
	{/if}
</div>

<form method="POST" autocomplete="off" {@attach clear}>
	<Card>
		<section>
			<h2>What to clear</h2>
			<Switch label="What to clear" name="whatToClear" options={CHOICES} bind:value={choice} />
			<p>All training data means workouts, setup, equipment and added exercises.</p>
			<div class="problem" role="alert">{form?.problems?.whatToClear}</div>
		</section>
	</Card>

	{#if choice}
		<Card as="section">
			<h2>What will go</h2>
			<ul>
				<li>{count(counts.workouts, 'workout')} and {count(counts.sets, 'set')}</li>
				{#if choice === 'allTrainingData'}
					<li>Your setup, its earlier versions and any proposed changes</li>
					<li>Your equipment: {count(counts.equipment, 'piece')}</li>
					<li>The exercises you added: {count(counts.addedExercises, 'exercise')}</li>
				{/if}
			</ul>
		</Card>
	{/if}

	<Card>
		<div class="confirm">
			<WarningBox title="You can't undo this in the app">
				<ul>
					<li>Your account, sign-in, connected apps and weight unit stay</li>
					<li>Clearing all training data brings back the default setup and equipment</li>
					<li>
						Server backups still hold the old data for a while: nightly ones until 14 newer ones
						replace them, and pre-upgrade ones until they're deleted
					</li>
				</ul>
			</WarningBox>

			<TextField
				variant="form"
				label={`Type "${CONFIRMATION_WORD}" to confirm`}
				name="confirmation"
				autocapitalize="off"
				spellcheck="false"
				bind:value={typed}
				error={form?.problems?.confirmation}
			/>
			<Button
				type="submit"
				variant="delete"
				size="large"
				disabled={!choice || !isConfirmationWord(typed) || isSending}
			>
				{choice ? BUTTON_TEXT[choice] : 'Clear data'}
			</Button>
		</div>
	</Card>
</form>

<Message {message} ondismiss={() => (message = null)} />

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	.confirm {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	section {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	/* Takes no room while there's nothing to say. */
	.result:not(:has(*)) {
		position: absolute;
	}

	p {
		margin: 0;
		color: var(--color-quiet);
	}

	ul {
		display: grid;
		gap: var(--space-2);
		margin: var(--space-2) 0 0;
		padding-left: var(--space-5);
	}

	.problem {
		color: var(--color-danger);
		font-size: var(--text-label);
		font-weight: 600;
	}

	.problem:empty {
		display: none;
	}
</style>
