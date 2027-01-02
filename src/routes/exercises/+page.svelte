<script lang="ts">
	import { enhance } from '$app/forms';
	import { EQUIPMENT_TYPES, MUSCLES, matchesQuery } from '#lib/exercises/index.ts';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ChoiceChips from '#lib/ui/ChoiceChips.svelte';
	import ExercisePicker from '#lib/ui/ExercisePicker.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type Exercise = PageProps['data']['exercises'][number];

	let query = $state('');
	let hidden = $derived(
		data.exercises.filter((exercise) => exercise.isHidden && matchesQuery(exercise, query))
	);

	let isAdding = $state(false);
	/** Made each time the panel opens, so that sending its form twice adds one exercise. */
	let requestId = $state('');
	let newName = $state('');
	let equipment = $state<string[]>([]);
	let mainMuscles = $state<string[]>([]);
	let secondaryMuscles = $state<string[]>([]);

	let isEditing = $state(false);
	/** Kept after the panel closes, so that it doesn't empty while closing. */
	let edited = $state<Exercise>();
	let editedName = $state('');

	/** What's wrong with the open panel's form, by field name. */
	let problems = $state<Record<string, string>>({});
	let formProblem = $state('');
	let done = $state<{ text: string } | null>(null);

	function startAdding(name: string) {
		requestId = crypto.randomUUID();
		newName = name;
		equipment = [];
		mainMuscles = [];
		secondaryMuscles = [];
		clearProblems();
		isAdding = true;
	}

	function startEditing(exercise: Exercise) {
		edited = exercise;
		editedName = exercise.name;
		clearProblems();
		isEditing = true;
	}

	function clearProblems() {
		problems = {};
		formProblem = '';
	}

	/** Sends a panel's form. It closes the panel if that worked, and keeps what was typed if not. */
	const send = (describeDone: (name: string) => string) =>
		enhance<{ name: string }, { problems: Record<string, string> }>(() => {
			clearProblems();
			return async ({ result, update }) => {
				if (result.type === 'error') {
					formProblem = "Couldn't save. Check your connection and try again.";
					return;
				}
				if (result.type === 'failure') {
					problems = result.data?.problems ?? {};
					formProblem = problems.id ?? '';
					return;
				}
				await update();
				if (result.type === 'success') {
					isAdding = isEditing = false;
					done = { text: describeDone(result.data!.name) };
				}
			};
		});
</script>

<svelte:head>
	<title>Exercises - Ironaut</title>
</svelte:head>

<PageHeader title="Exercises">
	{#snippet actions()}
		<Button variant="outlined" onclick={() => startAdding(query.trim())}>
			<Icon name="plus" size={20} /> Add exercise
		</Button>
	{/snippet}
</PageHeader>

{#snippet editButton(exercise: Exercise)}
	{#if exercise.isCustom}
		<Button
			variant="outlined"
			aria-label="Edit {exercise.name}"
			onclick={() => startEditing(exercise)}
		>
			Edit
		</Button>
	{/if}
{/snippet}

<!-- Together, so that only a band of the page's colour parts the two lists. -->
<div class="lists">
	<ExercisePicker exercises={data.exercises} bind:query end={editButton} onadd={startAdding} />

	{#if hidden.length > 0}
		<Card as="section">
			<h2 class="type-section-heading">Hidden</h2>
			<ul>
				{#each hidden as exercise (exercise.id)}
					<li>
						<ListRow title={exercise.name} detail="Custom · left out of searches">
							{#snippet end()}
								{@render editButton(exercise)}
							{/snippet}
						</ListRow>
					</li>
				{/each}
			</ul>
		</Card>
	{/if}
</div>

<Panel bind:open={isAdding} title="Add exercise">
	<form method="POST" action="?/add" {@attach send((name) => `Added ${name}.`)}>
		<input type="hidden" name="requestId" value={requestId} />
		<TextField
			variant="form"
			label="Name"
			name="name"
			bind:value={newName}
			autocomplete="off"
			maxlength={100}
			error={problems.name}
			required
		/>
		<ChoiceChips
			legend="Equipment type"
			name="equipment"
			type="radio"
			options={EQUIPMENT_TYPES}
			bind:chosen={equipment}
			error={problems.equipment}
		/>
		<ChoiceChips
			legend="Main muscles"
			name="mainMuscles"
			type="checkbox"
			options={MUSCLES}
			bind:chosen={mainMuscles}
			error={problems.mainMuscles}
		/>
		<ChoiceChips
			legend="Other muscles (optional)"
			name="secondaryMuscles"
			type="checkbox"
			options={MUSCLES}
			bind:chosen={secondaryMuscles}
			unavailable={mainMuscles}
		/>
		<p class="problem type-secondary" role="alert">{formProblem}</p>
		<Button type="submit" size="large">Add exercise</Button>
	</form>
</Panel>

<Panel bind:open={isEditing} title="Edit exercise">
	{#if edited}
		<form method="POST" action="?/rename" {@attach send((name) => `Renamed to ${name}.`)}>
			<input type="hidden" name="id" value={edited.id} />
			<TextField
				variant="form"
				label="Name"
				name="name"
				bind:value={editedName}
				autocomplete="off"
				maxlength={100}
				error={problems.name}
				required
			/>
			<p class="problem type-secondary" role="alert">{formProblem}</p>
			<Button type="submit" size="large">Rename</Button>
		</form>
		<form
			class="hiding"
			method="POST"
			action="?/setHidden"
			{@attach send((name) => (edited?.isHidden ? `${name} is back in the list.` : `Hid ${name}.`))}
		>
			<input type="hidden" name="id" value={edited.id} />
			<input type="hidden" name="isHidden" value={String(!edited.isHidden)} />
			<p class="type-secondary">
				A hidden exercise is left out of searches. Setups and history keep it.
			</p>
			<Button type="submit" variant="outlined" size="large">
				{edited.isHidden ? 'Show again' : 'Hide'}
			</Button>
		</form>
	{/if}
</Panel>

<Notice change={done} ondismiss={() => (done = null)} />

<style>
	.lists {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li:not(:last-child) {
		border-bottom: 1px solid var(--color-line);
	}

	form {
		display: flex;
		flex-direction: column;
		gap: var(--space-3-5);
	}

	.hiding {
		padding-top: var(--space-3-5);
		border-top: 1px solid var(--color-line);
	}

	p {
		margin: 0;
		color: var(--color-quiet);
	}

	/* Bold, as the fields' own errors are. The type role sets the weight, so this has to outrank it. */
	p.problem {
		color: var(--color-danger);
		font-weight: 600;
	}

	.problem:empty {
		display: none;
	}
</style>
