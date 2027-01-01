<script lang="ts">
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import TwoPanes from '#lib/ui/TwoPanes.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import ChangeList from './ChangeList.svelte';
	import ProposalPreview from './ProposalPreview.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	/** How many of an earlier revision's changes show before the rest are folded away. */
	const CHANGES_SHOWN = 3;

	/** What the last action said. Dismissing it empties this until the next one. */
	let reply = $derived(form);
	let sendProblem = $state<string | null>(null);
	let isSending = $state(false);

	// The server doesn't know the person's time zone, so dates are in UTC until the page is running.
	let isInBrowser = $state(false);
	onMount(() => {
		isInBrowser = true;
	});
	let dateFormat = $derived(
		new Intl.DateTimeFormat('en-GB', {
			dateStyle: 'medium',
			timeStyle: 'short',
			timeZone: isInBrowser ? undefined : 'UTC'
		})
	);

	const send = enhance(() => {
		isSending = true;
		sendProblem = null;
		return async ({ result, update }) => {
			if (result.type === 'error') {
				sendProblem = "Couldn't save. Check your connection and try again.";
			} else {
				// A refusal means the page is behind, so it's refreshed then too.
				await update({ refreshAll: true });
			}
			isSending = false;
		};
	});

	/** Such as "Zercher carry: barbell. Works abs, and also traps". */
	function describeExercise(
		exercise: PageProps['data']['waitingProposals'][number]['exercisesToAdd'][number]
	) {
		const main = exercise.mainMuscles.join(', ').replaceAll('-', ' ');
		const secondary = exercise.secondaryMuscles.join(', ').replaceAll('-', ' ');
		const also = secondary ? `, and also ${secondary}` : '';
		return `${exercise.name}: ${exercise.equipment}. Works ${main}${also}`;
	}

	let undoForm: HTMLFormElement;

	function undo() {
		// A second tap before the first is answered would restore twice.
		if (!isSending) undoForm.requestSubmit();
	}

	// Without the page's script the Undo button would do nothing, so it isn't offered.
	let change = $derived(
		reply?.done
			? { text: reply.done, undo: isInBrowser && reply.undoRevision ? undo : undefined }
			: null
	);

	function dismiss() {
		reply = null;
		sendProblem = null;
	}
</script>

<svelte:head>
	<title>Setup - Ironaut</title>
</svelte:head>

<TwoPanes>
	{#snippet first()}
		<PageHeader title="Setup">
			{#snippet back()}
				<Button variant="round" href="/workouts" label="Back to Workouts">
					<Icon name="left" />
				</Button>
			{/snippet}
		</PageHeader>

		{#each data.waitingProposals as proposal, i (proposal.id)}
			<section id="proposal-{proposal.id}">
				<h2>Proposed change</h2>
				<Card class="proposal">
					<p class="quiet">Proposed {dateFormat.format(proposal.createdAt)}</p>
					{#if proposal.isOutOfDate}
						<WarningBox
							title="Your setup or Ironaut's setup format has changed since this was proposed"
						>
							It can't be accepted. The list shows what it would have changed at the time.
						</WarningBox>
					{/if}
					{#if proposal.changes.length > 0}
						<ChangeList changes={proposal.changes} />
					{:else}
						<p>Nothing would change.</p>
					{/if}
					{#if !proposal.isOutOfDate && proposal.exercisesToAdd.length > 0}
						<h3>Custom exercises it would add</h3>
						<ChangeList changes={proposal.exercisesToAdd.map(describeExercise)} />
					{/if}
					{#if proposal.preview}
						<ProposalPreview preview={proposal.preview} unit={data.unit} />
					{/if}
					<div class="decisions">
						{#if !proposal.isOutOfDate}
							<form method="POST" action="?/accept" {@attach send}>
								<input type="hidden" name="proposalId" value={proposal.id} />
								<Button type="submit" variant={i === 0 ? 'filled' : 'soft'} disabled={isSending}>
									Accept
								</Button>
							</form>
						{/if}
						<form method="POST" action="?/reject" {@attach send}>
							<input type="hidden" name="proposalId" value={proposal.id} />
							<Button type="submit" variant="outlined" disabled={isSending}>Reject</Button>
						</form>
					</div>
				</Card>
			</section>
		{/each}

		<section>
			{#if data.setup}
				<h2>{data.setup.name}</h2>
				<p class="quiet">
					Days repeat in this order: {data.setup.rotation.join(', ')}.
					{#if data.setup.minRestDays}
						Rest at least {data.setup.minRestDays}
						{data.setup.minRestDays === 1 ? 'day' : 'days'} between workouts.
					{/if}
				</p>
				<!-- A full page load, so that the browser downloads the file the server sends. -->
				<form
					class="export"
					method="GET"
					action="/api/v1/setups/active/export"
					data-sveltekit-reload
				>
					<Button type="submit" variant="outlined">Export setup</Button>
					<p class="quiet">
						A file you can share, with your setup and its custom exercises. It leaves out your
						history, weights and equipment.
					</p>
				</form>
				{#each data.setup.days as day, i (i)}
					<h3>{day.name}</h3>
					<Card as="ul" rows>
						{#each day.exercises as exercise, j (j)}
							<li><ListRow title={exercise.name} detail={exercise.target} /></li>
						{/each}
					</Card>
				{/each}
			{:else}
				<h2>Your setup can't be shown</h2>
				<p>This version of Ironaut can't read the format it's saved in.</p>
			{/if}
		</section>

		<section>
			<h2>Import a setup</h2>
			<form
				class="import"
				method="POST"
				action="?/import"
				enctype="multipart/form-data"
				{@attach send}
			>
				<label for="setup-file">Setup file exported from another Ironaut server</label>
				<input id="setup-file" type="file" name="file" accept=".json,application/json" required />
				<Button type="submit" variant="outlined" disabled={isSending}>Import setup</Button>
				<p class="quiet">You'll see what would change before anything does.</p>
			</form>
			{#if reply?.importErrors?.length}
				<WarningBox title="What's wrong with the file">
					<ChangeList
						changes={reply.importErrors.map(({ path, message }) =>
							path ? `${path}: ${message}` : message
						)}
					/>
				</WarningBox>
			{/if}
		</section>
	{/snippet}

	{#snippet second()}
		<section>
			<h2>Earlier versions</h2>
			{#if data.earlierRevisions.length === 0}
				<p class="quiet">None yet. When your setup changes, you can go back from here.</p>
			{/if}
			{#each data.earlierRevisions as earlier (earlier.revision)}
				{const date = $derived(dateFormat.format(earlier.createdAt))}
				<Card class="revision">
					<div>
						<h3>{date}</h3>
						{#if earlier.name}<p class="quiet">{earlier.name}</p>{/if}
					</div>
					{#if earlier.changes === null}
						<p>Your first setup.</p>
					{:else if earlier.changes.length === 0}
						<p>No changes.</p>
					{:else}
						<ChangeList changes={earlier.changes.slice(0, CHANGES_SHOWN)} />
						{#if earlier.changes.length > CHANGES_SHOWN}
							<details>
								<summary>More changes ({earlier.changes.length - CHANGES_SHOWN})</summary>
								<ChangeList changes={earlier.changes.slice(CHANGES_SHOWN)} />
							</details>
						{/if}
					{/if}
					<form method="POST" action="?/restore" {@attach send}>
						<input type="hidden" name="revision" value={earlier.revision} />
						<Button
							type="submit"
							variant="outlined"
							aria-label="Restore the setup from {date}"
							disabled={isSending}
						>
							Restore
						</Button>
					</form>
				</Card>
			{/each}
		</section>
	{/snippet}
</TwoPanes>

<!-- What the message's Undo sends. -->
<form method="POST" action="?/restore" hidden bind:this={undoForm} {@attach send}>
	<input type="hidden" name="revision" value={reply?.undoRevision} />
</form>

<Notice {change} problem={sendProblem ?? reply?.problem} ondismiss={dismiss} />

<style>
	section,
	section :global(.proposal),
	section :global(.revision) {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	h2,
	h3 {
		overflow-wrap: anywhere;
	}

	h3 {
		margin: 0;
		font-size: var(--text-body);
	}

	p {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.quiet {
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	input[type='file'] {
		max-width: 100%;
		min-height: var(--tap);
	}

	.export,
	.import {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
	}

	.decisions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	summary {
		min-height: var(--tap);
		padding: var(--space-3) 0;
		cursor: pointer;
	}
</style>
