<script lang="ts">
	import { deserialize, enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import type { WorkoutSet } from '#lib/history/index.ts';
	import type { StoredSet } from '#lib/server/history/index.ts';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import { editable } from '#lib/ui/number.ts';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import { fieldNumber } from '#lib/weight.ts';
	import { describeExtras, describeLift, formatDate } from '../history-text.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let isEditing = $state(false);
	/** Kept after the panel closes, so that it doesn't empty while closing. */
	let editedSetId = $state('');
	let weight = $state('');
	let fullReps = $state('');
	let partialReps = $state('');
	let restPauseReps = $state('');
	let isWarmup = $state(false);
	let reachedFailure = $state(false);

	/** What's wrong with the panel's form, by field name. */
	let problems = $state<Record<string, string>>({});
	let formProblem = $state('');

	let change = $state.raw<{ text: string; undo: () => Promise<void> } | null>(null);
	let undoProblem = $state<string | null>(null);

	function startEditing(set: WorkoutSet) {
		editedSetId = set.id;
		weight = editable(fieldNumber(set.weightKg, data.weightUnit));
		fullReps = String(set.fullReps);
		partialReps = String(set.partialReps);
		restPauseReps = String(set.restPauseReps);
		isWarmup = set.isWarmup;
		reachedFailure = set.reachedFailure;
		problems = {};
		formProblem = '';
		isEditing = true;
	}

	async function undo(previous: StoredSet) {
		undoProblem = null;
		const body = new FormData();
		body.set('previous', JSON.stringify(previous));
		try {
			const response = await fetch('?/undo', {
				method: 'POST',
				headers: { 'x-sveltekit-action': 'true' },
				body
			});
			if (deserialize(await response.text()).type !== 'success') throw new Error('Refused');
			change = null;
			await refreshAll();
		} catch {
			undoProblem = "Couldn't undo. Check your connection and try again.";
		}
	}

	/** Sends a panel's form. It closes the panel if that worked, and keeps what was typed if not. */
	const save = enhance<{ previous: StoredSet }, { problems: Record<string, string> }>(
		({ action }) => {
			problems = {};
			formProblem = '';
			const done = action.search === '?/remove' ? 'Set removed' : 'Set saved';
			return async ({ result, update }) => {
				if (result.type === 'failure') {
					problems = result.data?.problems ?? {};
					formProblem = problems.set ?? '';
					return;
				}
				if (result.type !== 'success') {
					formProblem = "Couldn't save. Check your connection and try again.";
					return;
				}
				const { previous } = result.data!;
				await update({ reset: false });
				isEditing = false;
				undoProblem = null;
				change = { text: done, undo: () => undo(previous) };
			};
		}
	);

	function dismiss() {
		change = null;
		undoProblem = null;
	}
</script>

<svelte:head>
	<title>{data.dayName}, {formatDate(data.date)} · Ironaut</title>
</svelte:head>

<PageHeader title={data.dayName}>
	{#snippet back()}
		<Button variant="round" href="/history" label="Back to history">
			<Icon name="left" />
		</Button>
	{/snippet}
</PageHeader>

<p>{formatDate(data.date)}</p>

{#each data.exercises as exercise (exercise.position)}
	<section>
		<h2>{exercise.name}</h2>
		<Card as="ul" rows>
			{#each exercise.sets as set, index (set.id)}
				<li>
					<ListRow
						title={describeLift(set, data.weightUnit)}
						detail={describeExtras(set) || undefined}
					>
						{#snippet end()}
							<Button
								variant="outlined"
								aria-label="Edit set {index + 1} of {exercise.name}"
								onclick={() => startEditing(set)}
							>
								Edit
							</Button>
						{/snippet}
					</ListRow>
				</li>
			{/each}
		</Card>
	</section>
{:else}
	<p>This workout has no sets.</p>
{/each}

<Panel bind:open={isEditing} title="Edit set">
	<form method="POST" action="?/correct" {@attach save}>
		<input type="hidden" name="setId" value={editedSetId} />
		<input type="hidden" name="unit" value={data.weightUnit} />
		<div>
			<TextField
				variant="row"
				label="Weight"
				unit={data.weightUnit}
				name="weight"
				inputmode="decimal"
				autocomplete="off"
				bind:value={weight}
				error={problems.weightKg}
			/>
			<TextField
				variant="row"
				label="Full reps"
				name="fullReps"
				inputmode="numeric"
				autocomplete="off"
				bind:value={fullReps}
				error={problems.fullReps}
			/>
			<TextField
				variant="row"
				label="Partial reps"
				name="partialReps"
				inputmode="numeric"
				autocomplete="off"
				bind:value={partialReps}
				error={problems.partialReps}
			/>
			<TextField
				variant="row"
				label="Rest-pause reps"
				name="restPauseReps"
				inputmode="numeric"
				autocomplete="off"
				bind:value={restPauseReps}
				error={problems.restPauseReps}
			/>
		</div>
		<label><input type="checkbox" name="isWarmup" bind:checked={isWarmup} /> Warm-up</label>
		<label>
			<input type="checkbox" name="reachedFailure" bind:checked={reachedFailure} />
			Reached failure
		</label>
		<p class="problem" role="alert">{formProblem}</p>
		<Button type="submit" size="large">Save</Button>
	</form>
	<form method="POST" action="?/remove" {@attach save}>
		<input type="hidden" name="setId" value={editedSetId} />
		<Button type="submit" variant="delete" size="large">Remove set</Button>
	</form>
</Panel>

<Notice {change} problem={undoProblem} ondismiss={dismiss} />

<style>
	p {
		margin: 0;
		color: var(--color-quiet);
	}

	section,
	form {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	label {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: var(--tap);
	}

	input[type='checkbox'] {
		width: 1.25rem;
		height: 1.25rem;
		accent-color: var(--color-main);
	}

	.problem {
		color: var(--color-danger);
		font-weight: 600;
	}

	.problem:empty {
		display: none;
	}
</style>
