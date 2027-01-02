<!-- Step 3: what importing would do. Nothing has been stored yet. -->
<script lang="ts">
	import type { StrongImport } from '#lib/strong/index.ts';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import { formatKg, type WeightUnit } from '#lib/weight.ts';
	import { count, describeLeftOut, formatDate, heaviestKg } from './describe.ts';
	import type { Preview } from './send.ts';

	interface Props {
		preview: Preview;
		read: Extract<StrongImport, { ok: true }>;
		unit: WeightUnit;
		isSending: boolean;
		onback: () => void;
		onimport: () => void;
	}

	let { preview, read, unit, isSending, onback, onimport }: Props = $props();

	/** How many unreadable rows are listed before the rest are only counted. */
	const ROWS_SHOWN = 10;

	let counts = $derived(preview.counts);
	let heaviest = $derived(heaviestKg(read.workouts));
	let emptiedWorkouts = $derived(
		read.workouts.length - counts.newWorkouts - counts.existingWorkouts
	);
	let leftOut = $derived(describeLeftOut(read.leftOut));
	let unreadable = $derived(read.unreadableRows);
</script>

<Card>
	{#if counts.newWorkouts > 0}
		<h2>
			{count(counts.newWorkouts, 'workout')} and {count(counts.newSets, 'set')} will be added
		</h2>
		<p>
			{#if preview.firstDate === preview.lastDate}
				On {formatDate(preview.firstDate!)}
			{:else}
				From {formatDate(preview.firstDate!)} to {formatDate(preview.lastDate!)}
			{/if}
		</p>
	{:else}
		<h2>There's nothing to add</h2>
	{/if}
	{#if counts.existingWorkouts > 0}
		<p>
			{count(counts.existingWorkouts, 'workout')}
			{counts.existingWorkouts === 1 ? 'is' : 'are'} already in Ironaut, and won't change.
		</p>
	{/if}
	<p>
		Weights are read as {unit}.
		{#if heaviest > 0}The heaviest set in the file is {formatKg(heaviest, unit)}.{/if}
	</p>
</Card>

{#if preview.newExercises.length > 0}
	<Card>
		<section>
			<h2>New exercises</h2>
			<ul>
				{#each preview.newExercises as name, i (i)}
					<li>{name}</li>
				{/each}
			</ul>
		</section>
	</Card>
{/if}

<Card>
	<section>
		<h2>Left out</h2>
		<ul>
			{#each counts.leftOutExercises as { name, sets } (name)}
				<li>{name}: {count(sets, 'set')}, because you chose to leave it out</li>
			{/each}
			{#if emptiedWorkouts > 0}
				<li>{count(emptiedWorkouts, 'workout')} with nothing but left-out exercises</li>
			{/if}
			<li>How long each workout took, which isn't imported</li>
		</ul>
		{#if leftOut.length > 0}
			<h3>Across the whole file</h3>
			<ul>
				{#each leftOut as line (line)}
					<li>{line}</li>
				{/each}
			</ul>
		{/if}
		{#if unreadable.length > 0}
			<h3>{count(unreadable.length, 'row')} that couldn't be read</h3>
			<ul>
				{#each unreadable.slice(0, ROWS_SHOWN) as { row, message } (row)}
					<li>Row {row}: {message}</li>
				{/each}
				{#if unreadable.length > ROWS_SHOWN}
					<li>And {count(unreadable.length - ROWS_SHOWN, 'more row')}</li>
				{/if}
			</ul>
		{/if}
	</section>
</Card>

<div class="actions">
	{#if counts.newWorkouts > 0}
		<Button size="large" disabled={isSending} onclick={onimport}>
			{isSending ? 'Importing…' : 'Import'}
		</Button>
	{:else}
		<Button size="large" href="/history">See History</Button>
	{/if}
	<Button variant="outlined" size="large" disabled={isSending} onclick={onback}>Back</Button>
</div>

<style>
	section,
	.actions {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	h2,
	h3,
	p,
	ul {
		margin: 0;
		overflow-wrap: anywhere;
	}

	h3 {
		font-size: var(--text-body);
	}

	p {
		margin-top: var(--space-2);
		color: var(--color-quiet);
	}

	ul {
		padding-left: var(--space-5);
	}
</style>
