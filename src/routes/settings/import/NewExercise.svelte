<!-- The details of an exercise to add. It's only added when the workouts are imported. -->
<script lang="ts">
	import { untrack } from 'svelte';
	import { EQUIPMENT_TYPES, MUSCLES } from '#lib/exercises/index.ts';
	import type { NewStrongExercise } from '#lib/server/strong/index.ts';
	import Button from '#lib/ui/Button.svelte';
	import ChoiceChips from '#lib/ui/ChoiceChips.svelte';
	import TextField from '#lib/ui/TextField.svelte';

	interface Props {
		/** What the form starts with. */
		start: Partial<NewStrongExercise> & { name: string };
		ondone: (exercise: NewStrongExercise) => void;
	}

	let { start, ondone }: Props = $props();

	// The form is made again each time the panel opens.
	const first = untrack(() => start);
	let name = $state(first.name.slice(0, 100));
	let equipment = $state<string[]>(first.equipment ? [first.equipment] : []);
	let mainMuscles = $state<string[]>([...(first.mainMuscles ?? [])]);
	let secondaryMuscles = $state<string[]>([...(first.secondaryMuscles ?? [])]);
	let nameProblem = $state('');
	let muscleProblem = $state('');

	function submit(event: SubmitEvent) {
		event.preventDefault();
		const main = mainMuscles as NewStrongExercise['mainMuscles'];
		nameProblem = name.trim() ? '' : 'Give it a name';
		muscleProblem = main.length > 0 ? '' : 'Pick at least one muscle';
		if (nameProblem || muscleProblem) return;
		ondone({
			name: name.trim(),
			equipment: equipment[0] as NewStrongExercise['equipment'],
			mainMuscles: main,
			secondaryMuscles: secondaryMuscles.filter(
				(muscle) => !mainMuscles.includes(muscle)
			) as NewStrongExercise['mainMuscles']
		});
	}
</script>

<form onsubmit={submit}>
	<TextField
		variant="form"
		label="Name"
		bind:value={name}
		autocomplete="off"
		maxlength={100}
		error={nameProblem}
		required
	/>
	<ChoiceChips
		legend="Equipment type"
		name="equipment"
		type="radio"
		options={EQUIPMENT_TYPES}
		bind:chosen={equipment}
	/>
	<ChoiceChips
		legend="Main muscles"
		name="mainMuscles"
		type="checkbox"
		options={MUSCLES}
		bind:chosen={mainMuscles}
		error={muscleProblem}
	/>
	<ChoiceChips
		legend="Other muscles (optional)"
		name="secondaryMuscles"
		type="checkbox"
		options={MUSCLES}
		bind:chosen={secondaryMuscles}
		unavailable={mainMuscles}
	/>
	<Button type="submit" size="large">Use this new exercise</Button>
</form>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: var(--space-3-5);
	}
</style>
