<script lang="ts">
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import TwoPanes from '#lib/ui/TwoPanes.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import ChangeList from './ChangeList.svelte';
	import ChangeReview from './ChangeReview.svelte';
	import SetupLinks from './SetupLinks.svelte';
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

	/** A screen has one coral button, so only this proposal's accept button is. */
	let firstAcceptable = $derived(data.waitingProposals.find(({ isOutOfDate }) => !isOutOfDate));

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

<!-- Only so that this page's styles can reach the panes. -->
<div class="setup">
	<TwoPanes>
		{#snippet first()}
			<PageHeader title="Setup" />
			<div class="sections">
				<SetupLinks />

				{#each data.waitingProposals as proposal (proposal.id)}
					<ChangeReview
						{proposal}
						proposedOn={dateFormat.format(proposal.createdAt)}
						unit={data.unit}
						isMainChoice={proposal.id === firstAcceptable?.id}
						{isSending}
						{send}
					/>
				{/each}

				<section class="sections">
					{#if data.setup}
						<Card class="summary">
							<h2 class="type-section-heading">{data.setup.name}</h2>
							<p class="quiet type-secondary">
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
								<p class="quiet type-secondary">
									A file you can share, with your setup and its custom exercises. It leaves out your
									history, weights and equipment.
								</p>
							</form>
						</Card>
						{#each data.setup.days as day, i (i)}
							<Card as="section" rows>
								<h3 class="type-section-heading">{day.name}</h3>
								<ul>
									{#each day.exercises as exercise, j (j)}
										<li><ListRow title={exercise.name} detail={exercise.target} /></li>
									{/each}
								</ul>
							</Card>
						{/each}
					{:else}
						<Card class="summary">
							<h2 class="type-section-heading">Your setup can't be shown</h2>
							<p>This version of Ironaut can't read the format it's saved in.</p>
						</Card>
					{/if}
				</section>

				<Card as="section">
					<h2 class="type-section-heading">Import a setup</h2>
					<form
						class="import"
						method="POST"
						action="?/import"
						enctype="multipart/form-data"
						{@attach send}
					>
						<label for="setup-file">Setup file exported from another Ironaut server</label>
						<input
							id="setup-file"
							type="file"
							name="file"
							accept=".json,application/json"
							required
						/>
						<Button type="submit" variant="outlined" disabled={isSending}>Import setup</Button>
						<p class="quiet type-secondary">You'll see what would change before anything does.</p>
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
				</Card>
			</div>
		{/snippet}

		{#snippet second()}
			<Card as="section" rows>
				<h2 class="type-section-heading">Earlier versions</h2>
				{#if data.earlierRevisions.length === 0}
					<p class="none quiet type-secondary">
						None yet. When your setup changes, you can go back from here.
					</p>
				{/if}
				{#each data.earlierRevisions as earlier (earlier.revision)}
					{const date = $derived(dateFormat.format(earlier.createdAt))}
					<div class="revision">
						<div>
							<h3>{date}</h3>
							{#if earlier.name}<p class="quiet type-secondary">{earlier.name}</p>{/if}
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
					</div>
				{/each}
			</Card>
		{/snippet}
	</TwoPanes>
</div>

<!-- What the message's Undo sends. -->
<form method="POST" action="?/restore" hidden bind:this={undoForm} {@attach send}>
	<input type="hidden" name="revision" value={reply?.undoRevision} />
</form>

<Notice {change} problem={sendProblem ?? reply?.problem} ondismiss={dismiss} />

<style>
	.setup {
		display: contents;
	}

	/* In one column, the second pane's section is one band below the first's last. */
	:global(:root:not([data-layout='split'])) .setup :global(.two-panes) {
		gap: var(--gap-cards);
	}

	/* Sections on both sides of the fold would otherwise run into each other. */
	:global(:root[data-layout='split']) .setup :global(.pane + .pane) {
		border-left: 1px solid var(--color-line);
	}

	.sections {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	section :global(.summary),
	.import,
	.export {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.sections > :global(section.card:not(.rows)) {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	h2,
	h3 {
		margin: 0;
		overflow-wrap: anywhere;
	}

	/* A heading over rows gets the room that a section's padding gives elsewhere. */
	.setup :global(.rows > h2),
	.setup :global(.rows > h3) {
		padding: var(--space-3) 0 var(--space-1);
	}

	.revision h3 {
		font-size: var(--text-body);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li:not(:last-child),
	.revision:not(:last-child) {
		border-bottom: 1px solid var(--color-line);
	}

	.revision {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
		padding: var(--space-3-5) 0;
	}

	.none {
		padding-bottom: var(--space-3);
	}

	p {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.quiet {
		color: var(--color-quiet);
	}

	.export,
	.import {
		align-items: flex-start;
	}

	input[type='file'] {
		width: 100%;
		min-height: var(--tap);
		font-size: var(--text-second);
	}

	input[type='file']::file-selector-button {
		min-height: var(--tap);
		margin-right: var(--space-3);
		padding: 0 var(--space-4);
		border: 1.5px solid var(--color-field);
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--color-text);
		font: inherit;
		font-weight: 700;
		cursor: pointer;
	}

	summary {
		min-height: var(--tap);
		padding: var(--space-3) 0;
		cursor: pointer;
	}
</style>
