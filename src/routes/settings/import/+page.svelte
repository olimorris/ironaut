<!--
	Imports workouts from a Strong export. The file and every choice are kept here until the person
	leaves, and nothing is stored until they press Import.
-->
<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { invalidateAll } from '$app/navigation';
	import type { ExerciseChoice } from '#lib/server/strong/index.ts';
	import { suggestExercise } from '#lib/strong/index.ts';
	import Card from '#lib/ui/Card.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import CheckExercises from './CheckExercises.svelte';
	import ChooseFile, { type ReadFile } from './ChooseFile.svelte';
	import { count, exerciseNames } from './describe.ts';
	import PreviewImport from './PreviewImport.svelte';
	import { send, type Imported, type Preview } from './send.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let step = $state<'choose' | 'match' | 'preview' | 'done'>('choose');
	let file = $state.raw<File>();
	// Starts as theirs. Changing it here is about this file only.
	let unit = $state(untrack(() => data.unit));
	let chosen = $state.raw<ReadFile>();
	let names = $state.raw<{ name: string; sets: number; isMatched: boolean }[]>([]);
	const choices = new SvelteMap<string, ExerciseChoice>();
	let preview = $state.raw<Preview>();
	let imported = $state.raw<Imported>();
	let isSending = $state(false);
	let problem = $state('');

	async function show(next: typeof step) {
		step = next;
		problem = '';
		await tick();
		window.scrollTo(0, 0);
	}

	/** Matches the names of a newly read file. The same file read again keeps their choices. */
	function useFile(read: ReadFile) {
		if (read.file !== chosen?.file) choices.clear();
		chosen = read;
		names = exerciseNames(read.read.workouts).map(({ name, sets }) => {
			const match = suggestExercise(name, data.exercises);
			if (match && !choices.has(name)) {
				choices.set(name, { kind: 'existing', exerciseId: match.id });
			}
			return { name, sets, isMatched: match !== undefined };
		});
		show('match');
	}

	async function sendAs<Reply extends Preview | Imported>(action: 'preview' | 'import') {
		isSending = true;
		problem = '';
		const result = await send<Reply>(action, {
			text: chosen!.text,
			unit,
			timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
			choices
		});
		isSending = false;
		if ('problem' in result) {
			problem = result.problem;
			return undefined;
		}
		return result.reply;
	}

	async function check() {
		const reply = await sendAs<Preview>('preview');
		if (!reply) return;
		preview = reply;
		show('preview');
	}

	async function importWorkouts() {
		const reply = await sendAs<Imported>('import');
		if (!reply) return;
		imported = reply;
		show('done');
		// So that new exercises are listed, and the device's copy of history is downloaded again.
		void invalidateAll();
	}

	function startAgain() {
		file = chosen = undefined;
		choices.clear();
		show('choose');
	}
</script>

<svelte:head>
	<title>Import from Strong - Ironaut</title>
</svelte:head>

<PageHeader title="Import from Strong">
	{#snippet back()}
		<Button variant="round" href="/settings" label="Back to settings">
			<Icon name="left" size={22} />
		</Button>
	{/snippet}
</PageHeader>

{#if step === 'choose'}
	<ChooseFile bind:file bind:unit onread={useFile} />
{:else if step === 'match'}
	<CheckExercises
		{names}
		{choices}
		exercises={data.exercises}
		{isSending}
		onback={() => show('choose')}
		oncontinue={check}
	/>
{:else if step === 'preview' && preview && chosen}
	<PreviewImport
		{preview}
		read={chosen.read}
		{unit}
		{isSending}
		onback={() => show('match')}
		onimport={importWorkouts}
	/>
{:else if imported}
	{const counts = $derived(imported.counts)}
	<div class="done" role="status">
		<Card>
			{#if counts.newWorkouts > 0}
				<h2>
					Added {count(counts.newWorkouts, 'workout')} and {count(counts.newSets, 'set')}
				</h2>
				{#if counts.existingWorkouts > 0}
					<p>
						{count(counts.existingWorkouts, 'workout')}
						{counts.existingWorkouts === 1 ? 'was' : 'were'} already in Ironaut.
					</p>
				{/if}
			{:else}
				<h2>Nothing new was added</h2>
				<p>
					{count(counts.existingWorkouts, 'workout')} from this file
					{counts.existingWorkouts === 1 ? 'is' : 'are'} already in Ironaut.
				</p>
			{/if}
		</Card>
	</div>
	<Button size="large" href="/history">See History</Button>
	<Button variant="outlined" size="large" onclick={startAgain}>Import another file</Button>
{/if}

{#if problem}
	<!-- Scrolled to, because it's under the buttons, where a phone may not show it. -->
	<WarningBox
		title="That didn't work"
		role="alert"
		{@attach (box) => box.scrollIntoView({ block: 'center' })}
	>
		{problem}
		{#if step === 'preview'}
			Trying again won't add anything twice.
		{/if}
	</WarningBox>
{/if}

<style>
	h2,
	p {
		margin: 0;
	}

	p {
		margin-top: var(--space-2);
		color: var(--color-quiet);
	}
</style>
