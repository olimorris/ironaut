<!--
	Step 2: what to do with each exercise name in the file. Names that had no match come first, and
	stay there once they're decided, so that rows don't move under the person's finger.
-->
<script lang="ts">
	import { EQUIPMENT_TYPES } from '#lib/exercises/index.ts';
	import type { ExerciseChoice, NewStrongExercise } from '#lib/server/strong/index.ts';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ExercisePicker, { type PickableExercise } from '#lib/ui/ExercisePicker.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { count } from './describe.ts';
	import NewExercise from './NewExercise.svelte';

	interface Name {
		name: string;
		sets: number;
		/** Whether Ironaut found an exercise for it. */
		isMatched: boolean;
	}

	interface Props {
		names: Name[];
		exercises: readonly PickableExercise[];
		/** By Strong name. A name with none is undecided. */
		choices: Map<string, ExerciseChoice>;
		onback: () => void;
		oncontinue: () => void;
		/** Nothing can be changed meanwhile, so that the preview is of the choices that are imported. */
		isSending: boolean;
	}

	let { names, exercises, choices, onback, oncontinue, isSending }: Props = $props();

	let unmatched = $derived(names.filter((name) => !name.isMatched));
	let matched = $derived(names.filter((name) => name.isMatched));
	let undecided = $derived(names.filter(({ name }) => !choices.has(name)).length);
	let undecidedText = $derived(
		`Decide what to do with ${count(undecided, 'exercise name')} before going on.`
	);

	let isChoosing = $state(false);
	/** Kept after the panel closes, so that it doesn't empty while closing. */
	let chosenName = $state('');
	let isMakingNew = $state(false);
	let query = $state('');

	function open(name: string) {
		chosenName = name;
		isMakingNew = false;
		query = '';
		isChoosing = true;
	}

	function choose(choice: ExerciseChoice) {
		choices.set(chosenName, choice);
		isChoosing = false;
	}

	function describe(name: string) {
		const choice = choices.get(name);
		if (!choice) return 'Not decided yet';
		if (choice.kind === 'leaveOut') return 'Left out';
		if (choice.kind === 'new') return `New exercise: ${choice.exercise.name}`;
		return exercises.find((exercise) => exercise.id === choice.exerciseId)?.name ?? '';
	}

	/** What the new-exercise form starts with: the Strong name, and the equipment in its brackets. */
	function startFor(name: string): Partial<NewStrongExercise> & { name: string } {
		const choice = choices.get(name);
		if (choice?.kind === 'new') return choice.exercise;
		const bracketed = name.toLowerCase().match(/\(([^)]*)\)/)?.[1];
		return { name, equipment: EQUIPMENT_TYPES.find((type) => type === bracketed) };
	}
</script>

{#snippet rows(list: Name[])}
	<ul>
		{#each list as { name, sets } (name)}
			{const isDecided = $derived(choices.has(name))}
			<li>
				<ListRow title={name} detail={describe(name)} lines={[count(sets, 'set')]}>
					{#snippet end()}
						<Button
							variant={isDecided ? 'outlined' : 'soft'}
							aria-label={isDecided
								? `Change the exercise for ${name}`
								: `Choose an exercise for ${name}`}
							disabled={isSending}
							onclick={() => open(name)}
						>
							{isDecided ? 'Change' : 'Choose'}
						</Button>
					{/snippet}
				</ListRow>
			</li>
		{/each}
	</ul>
{/snippet}

<Card><p>Check which Ironaut exercise each name in your file goes to.</p></Card>

{#if unmatched.length > 0}
	<Card>
		<section>
			<h2>No match in Ironaut</h2>
			<p>For each, pick an exercise, add it as a new one or leave it out.</p>
			{@render rows(unmatched)}
		</section>
	</Card>
{/if}

{#if matched.length > 0}
	<Card>
		<section>
			<h2>Matched</h2>
			{@render rows(matched)}
		</section>
	</Card>
{/if}

<Card>
	<div class="actions">
		<p role="status">{undecided > 0 ? undecidedText : ''}</p>
		<Button size="large" disabled={undecided > 0 || isSending} onclick={oncontinue}>
			{isSending ? 'Checking…' : 'Continue'}
		</Button>
		<Button variant="outlined" size="large" disabled={isSending} onclick={onback}>Back</Button>
	</div>
</Card>

<Panel bind:open={isChoosing} title={chosenName}>
	{#if isMakingNew}
		<NewExercise
			start={startFor(chosenName)}
			ondone={(exercise) => choose({ kind: 'new', exercise })}
		/>
	{:else}
		<div class="actions">
			<Button variant="soft" size="large" onclick={() => (isMakingNew = true)}>
				Add as a new exercise
			</Button>
			<Button variant="outlined" size="large" onclick={() => choose({ kind: 'leaveOut' })}>
				Leave it out
			</Button>
		</div>
		<ExercisePicker
			{exercises}
			bind:query
			onpick={(exercise) => choose({ kind: 'existing', exerciseId: exercise.id })}
		/>
	{/if}
</Panel>

<style>
	section,
	.actions {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	p {
		margin: 0;
		color: var(--color-quiet);
	}

	p:empty {
		display: none;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li:not(:last-child) {
		border-bottom: 1px solid var(--color-line);
	}
</style>
