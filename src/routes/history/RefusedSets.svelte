<!-- Changes to sets that the server refused, with its reason. Draws nothing when there are none. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { sendWaiting } from '#lib/offline/send.ts';
	import type { UnsentSet } from '#lib/offline/queue.ts';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import type { WeightUnit } from '#lib/weight.ts';
	import { onWorkoutStorageChange, type WorkoutStorage } from '#lib/workout/storage.ts';
	import { describeLift, formatDate } from './history-text.ts';
	import Lift from './Lift.svelte';

	interface Props {
		storage: WorkoutStorage;
		exercises: readonly { id: string; name: string }[];
		weightUnit: WeightUnit;
	}

	let { storage, exercises, weightUnit }: Props = $props();

	/** Empty until the page is in the browser, because the server can't read the device. */
	let refused = $state.raw<UnsentSet[]>([]);
	const readDevice = () => (refused = storage.readRefusedSets());
	onMount(() => onWorkoutStorageChange(readDevice));
	$effect(() => void readDevice());

	const nameOf = (exerciseId: string) =>
		exercises.find(({ id }) => id === exerciseId)?.name ?? 'Unknown exercise';

	function describeChange({ edit, removal }: UnsentSet) {
		if (removal) return 'Removing this set was refused';
		return edit ? 'Changing this set was refused' : 'This set was refused';
	}

	function sendAgain(id: string) {
		storage.retryRefused(id);
		void sendWaiting();
	}
</script>

{#if refused.length > 0}
	<section>
		<h2>Refused by the server</h2>
		{#each refused as unsent (unsent.id)}
			{const name = $derived(nameOf(unsent.set.exercise))}
			{const setName = $derived(`${name}, ${describeLift(unsent.set, weightUnit)}`)}
			<Card>
				<p><strong>{name}, <Lift set={unsent.set} unit={weightUnit} /></strong></p>
				<p class="quiet">{formatDate(unsent.session.date)}</p>
				<p>{describeChange(unsent)}: {unsent.refusal}</p>
				<div class="buttons">
					<Button
						variant="soft"
						aria-label="Send again: {setName}"
						onclick={() => sendAgain(unsent.id)}
					>
						Send again
					</Button>
					<Button
						variant="outlined"
						aria-label="Discard: {setName}"
						onclick={() => storage.discardRefused(unsent.id)}
					>
						Discard
					</Button>
				</div>
			</Card>
		{/each}
	</section>
{/if}

<style>
	section {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	p {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.quiet {
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-3);
	}
</style>
