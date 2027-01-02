<!--
	One waiting proposal, for the person to accept or not. It's one column, and two on a wide desktop:
	what changes on the left, and what they'd notice and the buttons on the right.
-->
<script lang="ts">
	import type { Attachment } from 'svelte/attachments';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import type { WeightUnit } from '#lib/weight.ts';
	import ChangeList from './ChangeList.svelte';
	import ProposalPreview from './ProposalPreview.svelte';
	import SetupFileLines from './SetupFileLines.svelte';
	import type { PageProps } from './$types';

	type Proposal = PageProps['data']['waitingProposals'][number];

	interface Props {
		proposal: Proposal;
		/** When it was proposed, as it's shown. */
		proposedOn: string;
		unit: WeightUnit;
		/** Whether its accept button is the screen's main button. */
		isMainChoice: boolean;
		/** True while any answer is on its way. */
		isSending: boolean;
		/** Sends a form without leaving the page. */
		send: Attachment<HTMLFormElement>;
	}

	let { proposal, proposedOn, unit, isMainChoice, isSending, send }: Props = $props();

	let { shortChange, changes, preview, fileLines, isOutOfDate } = $derived(proposal);
	let exercisesToAdd = $derived(isOutOfDate ? [] : proposal.exercisesToAdd);
	let hasSomethingToNotice = $derived(
		exercisesToAdd.length > 0 || Boolean(preview?.replay || preview?.screen)
	);

	function plainHeading(count: number) {
		if (count === 0) return 'No changes to your setup';
		return count === 1 ? '1 change to your setup' : `${count} changes to your setup`;
	}

	/** Such as "Zercher carry: barbell. Works abs, and also traps". */
	function describeExercise(exercise: Proposal['exercisesToAdd'][number]) {
		const main = exercise.mainMuscles.join(', ').replaceAll('-', ' ');
		const secondary = exercise.secondaryMuscles.join(', ').replaceAll('-', ' ');
		const also = secondary ? `, and also ${secondary}` : '';
		return `${exercise.name}: ${exercise.equipment}. Works ${main}${also}`;
	}
</script>

<section id="proposal-{proposal.id}">
	<Card class="proposal">
		<header>
			<p class="quiet">Proposed {proposedOn}</p>
			<h2 class="type-current-exercise">{shortChange?.heading ?? plainHeading(changes.length)}</h2>
		</header>
		{#if isOutOfDate}
			<WarningBox title="Your setup or Ironaut's setup format has changed since this was proposed">
				It can't be accepted. The list shows what it would have changed at the time.
			</WarningBox>
		{/if}

		<div class="columns">
			<div class="column">
				{#if shortChange}
					<dl>
						<div>
							<dt>Now</dt>
							<dd class="type-list-target">{shortChange.now}</dd>
						</div>
						<div class="after">
							<dt>After</dt>
							<dd class="type-list-target">{shortChange.after}</dd>
						</div>
					</dl>
				{:else if changes.length > 0}
					<div class="changes">
						<ChangeList {changes} />
					</div>
				{:else}
					<p>Nothing would change.</p>
				{/if}
				{#if fileLines && fileLines.length > 0}
					<div class="setup-file">
						<h3>In your setup file</h3>
						<SetupFileLines lines={fileLines} />
					</div>
				{/if}
			</div>

			<div class="column">
				{#if hasSomethingToNotice}
					<h3>What you'd notice</h3>
					{#if preview}
						<ProposalPreview {preview} {unit} />
					{/if}
					{#if exercisesToAdd.length > 0}
						<h4>Custom exercises it would add</h4>
						<ChangeList changes={exercisesToAdd.map(describeExercise)} />
					{/if}
				{/if}
				{#if !isOutOfDate}
					<p class="undo quiet">You can undo this in Setup at any time.</p>
				{/if}
				<div class="decisions">
					<form method="POST" action="?/reject" {@attach send}>
						<input type="hidden" name="proposalId" value={proposal.id} />
						<Button type="submit" variant="outlined" size="large" disabled={isSending}>
							Keep as is
						</Button>
					</form>
					{#if !isOutOfDate}
						<form method="POST" action="?/accept" {@attach send}>
							<input type="hidden" name="proposalId" value={proposal.id} />
							<Button
								type="submit"
								variant={isMainChoice ? 'filled' : 'soft'}
								size="large"
								disabled={isSending}
							>
								Accept change
							</Button>
						</form>
					{/if}
				</div>
			</div>
		</div>
	</Card>
</section>

<style>
	section :global(.proposal),
	.columns,
	.column,
	.setup-file {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
	}

	section :global(.proposal),
	.columns {
		gap: var(--gap-sections);
	}

	h2,
	h3,
	h4,
	p,
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}

	h3 {
		font-size: var(--text-section);
	}

	h4 {
		font-size: var(--text-body);
	}

	.quiet,
	dt {
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	dl {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-2);
		margin: 0;
	}

	dl > div {
		padding: var(--space-3);
		border-radius: var(--radius-tile);
		background: var(--color-bg);
	}

	dl > .after {
		background: var(--color-tint);
	}

	.after dt {
		color: var(--color-text);
	}

	/* The setup file is only for the desktop layout. */
	.setup-file {
		display: none;
	}

	.decisions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.decisions form {
		display: flex;
		flex: 1 1 9rem;
		flex-direction: column;
	}

	@media (min-width: 768px) {
		:global(:where(:root:not([data-layout='split']))) .setup-file {
			display: flex;
		}
	}

	@media (min-width: 1000px) {
		:global(:where(:root:not([data-layout='split']))) .columns {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			align-items: start;
		}

		/* Here the line about undoing goes under the buttons. */
		:global(:where(:root:not([data-layout='split']))) .undo {
			order: 1;
		}
	}
</style>
