<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { toLabel } from '#lib/ui/ExercisePicker.svelte';
	import EquipmentForm from './EquipmentForm.svelte';
	import PlatesForm from './PlatesForm.svelte';
	import { platesFieldFor, summarise } from './weight-fields.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type Piece = PageProps['data']['equipment'][number];

	let isAdding = $state(false);
	let isEditing = $state(false);
	let isEditingPlates = $state(false);
	/** Kept after the panel closes, so that it doesn't empty while closing. */
	let edited = $state.raw<Piece>();
	let done = $state.raw<{ text: string } | null>(null);

	let isLastOfType = $derived(
		data.equipment.filter((piece) => piece.type === edited?.type).length === 1
	);

	function startEditing(piece: Piece) {
		edited = piece;
		isEditing = true;
	}

	function finish(text: string) {
		isAdding = isEditing = isEditingPlates = false;
		done = { text };
	}
</script>

<svelte:head>
	<title>Equipment - Ironaut</title>
</svelte:head>

<PageHeader title="Equipment">
	{#snippet back()}
		<Button variant="round" href="/settings" label="Back to settings">
			<Icon name="left" size={22} />
		</Button>
	{/snippet}
	{#snippet actions()}
		<Button variant="outlined" onclick={() => (isAdding = true)}>
			<Icon name="plus" size={20} /> Add
		</Button>
	{/snippet}
</PageHeader>

<Card>
	<p>
		Ironaut has already added starting equipment for you. Check it against what your gym has,
		because the weights you're asked to lift come from this list.
	</p>
</Card>

{#if data.equipment.length > 0}
	<Card as="ul" rows>
		{#each data.equipment as piece (piece.id)}
			<li>
				<ListRow
					title={piece.name}
					detail={toLabel(piece.type)}
					lines={[summarise(piece.weights, data.unit)]}
				>
					{#snippet end()}
						<Button
							variant="outlined"
							aria-label="Edit {piece.name}"
							onclick={() => startEditing(piece)}
						>
							Edit
						</Button>
					{/snippet}
				</ListRow>
			</li>
		{/each}
	</Card>
{:else}
	<Card><p>You have no equipment. Add what you can load.</p></Card>
{/if}

<Card rows>
	<ListRow
		title="Plates"
		detail="For all your barbells"
		lines={[`${platesFieldFor(data.platesKg, data.unit)} ${data.unit}`]}
	>
		{#snippet end()}
			<Button variant="outlined" aria-label="Edit plates" onclick={() => (isEditingPlates = true)}>
				Edit
			</Button>
		{/snippet}
	</ListRow>
</Card>

<Panel bind:open={isAdding} title="Add equipment">
	<EquipmentForm unit={data.unit} ondone={finish} />
</Panel>

<Panel bind:open={isEditing} title="Edit equipment" detail={edited && toLabel(edited.type)}>
	{#if edited}
		<EquipmentForm piece={edited} unit={data.unit} {isLastOfType} ondone={finish} />
	{/if}
</Panel>

<Panel bind:open={isEditingPlates} title="Edit plates">
	<PlatesForm
		platesKg={data.platesKg}
		unit={data.unit}
		onsaved={() => finish('Saved your plates.')}
	/>
</Panel>

<Notice change={done} ondismiss={() => (done = null)} />

<style>
	p {
		margin: 0;
		color: var(--color-quiet);
	}
</style>
