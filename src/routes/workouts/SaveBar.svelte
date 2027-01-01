<!-- The Save button, with what to know before pressing it. -->
<script lang="ts">
	import { connection } from '#lib/offline/connection.svelte.ts';
	import Button from '#lib/ui/Button.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';

	interface Props {
		hasWaitingProposal: boolean;
		hasWorkoutInProgress: boolean;
		/** Why it wasn't saved. */
		problems: string[];
		isSending: boolean;
		onsave: () => void;
	}

	let { hasWaitingProposal, hasWorkoutInProgress, problems, isSending, onsave }: Props = $props();
</script>

{#if hasWaitingProposal}
	<WarningBox title="A change is waiting for you on Setup">
		It can't be accepted after you save.
	</WarningBox>
{/if}
{#if hasWorkoutInProgress}
	<WarningBox title="A workout is in progress on this device">
		It keeps the version it started with. Saving doesn't change it.
	</WarningBox>
{/if}
<!-- Always here, because screen readers only announce changes to an alert they know about. -->
<div role="alert">
	{#if problems.length > 0}
		<WarningBox title="Not saved">
			<ul>
				{#each problems as problem, index (index)}
					<li>{problem}</li>
				{/each}
			</ul>
		</WarningBox>
	{/if}
</div>
{#if connection.isOffline}
	<p>Editing needs a connection. What you've changed stays here.</p>
{/if}
<Button size="large" disabled={isSending || connection.isOffline} onclick={onsave}>Save</Button>

<style>
	[role='alert']:empty {
		position: absolute;
	}

	ul {
		margin: 0;
		padding-left: var(--space-4);
	}

	p {
		margin: 0;
		color: var(--color-quiet);
		font-size: var(--text-second);
	}
</style>
