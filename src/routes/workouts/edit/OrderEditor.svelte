<!-- Changes the order that workouts come round in. Nothing changes until Save. -->
<script lang="ts">
	import { untrack } from 'svelte';
	import { moveInRotation } from '#lib/setup/edit/index.ts';
	import type { SetupToEdit } from '#lib/server/setups/index.ts';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import { askBeforeLeaving } from './leaving.ts';
	import ReorderList from './ReorderList.svelte';
	import SaveBar from './SaveBar.svelte';
	import { send } from '../send.ts';

	interface Props {
		editing: SetupToEdit;
		hasWorkoutInProgress: boolean;
		/** Called with the revision to restore to undo the save, or with nothing if nothing changed. */
		onsaved: (saved: { undoRevision: number } | null) => void;
	}

	let { editing, hasWorkoutInProgress, onsaved }: Props = $props();

	// Taken once, so that new data from the server doesn't replace the order being made.
	const { setup: opened, revision } = untrack(() => editing);

	let setup = $state.raw(opened);
	/** A workout can have several places, so each place has an ID of its own. */
	let places = $state.raw(opened.programme.rotation.map((key, id) => ({ id, key })));
	let isDirty = $derived(
		JSON.stringify(setup.programme.rotation) !== JSON.stringify(opened.programme.rotation)
	);

	let isSending = $state(false);
	let isSaved = false;
	let refusal = $state<string | null>(null);

	const workoutName = (key: string) => opened.programme.days[key].name;

	function nameInList({ key }: { key: string }, index: number): string {
		const isRepeated = places.filter((place) => place.key === key).length > 1;
		return isRepeated ? `${workoutName(key)} (number ${index + 1})` : workoutName(key);
	}

	askBeforeLeaving(() => isDirty && !isSaved);

	function move(from: number, to: number) {
		setup = moveInRotation(setup, from, to);
		const moved = [...places];
		moved.splice(to, 0, ...moved.splice(from, 1));
		places = moved;
	}

	async function save() {
		refusal = null;
		if (!isDirty) return onsaved(null);

		isSending = true;
		const result = await send<{ undoRevision: number }>('save', {
			setup: JSON.stringify(setup),
			openedRevision: String(revision)
		});
		isSending = false;
		if ('problem' in result) {
			refusal = result.problem;
			return;
		}
		isSaved = true;
		onsaved(result.reply);
	}
</script>

<PageHeader title="Change order">
	{#snippet back()}
		<Button variant="round" href="/workouts" label="Back to Workouts">
			<Icon name="left" />
		</Button>
	{/snippet}
</PageHeader>

<div class="sections">
	<Card>
		<p>Workouts come round in this order, then start again.</p>
		<!-- A move made while it's sending wouldn't be saved. -->
		<div inert={isSending}>
			<ReorderList items={places} nameOf={nameInList} onmove={move}>
				{#snippet row(place)}
					<h2 class="type-section-heading">{workoutName(place.key)}</h2>
				{/snippet}
			</ReorderList>
		</div>
	</Card>

	<SaveBar
		hasWaitingProposal={editing.hasWaitingProposal}
		{hasWorkoutInProgress}
		{refusal}
		{isSending}
		onsave={save}
	/>
</div>

<style>
	.sections {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	p {
		margin: 0;
	}

	h2 {
		overflow-wrap: anywhere;
	}
</style>
