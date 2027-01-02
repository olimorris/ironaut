<!-- An exercise's note, rest times and superset, behind one button that starts closed. -->
<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import { formatCountdown } from '#lib/workout/components/countdown.ts';
	import { describeRestTime } from '#lib/workout/workouts.ts';
	import {
		changeSetRest,
		MOST_REST_FIELDS,
		readSetRests,
		setRestsEachSet,
		type DraftExercise
	} from './draft.ts';

	interface Props {
		exercise: DraftExercise;
		/** Tells this exercise apart from the others, in the names of its controls. */
		name: string;
		/** The length of the setup's rest timer in seconds, or null if it has none. */
		restTimerLength: number | null;
		/** Whether there's a next exercise that isn't in a superset with this one. */
		canGroup: boolean;
		ongroup: () => void;
		ontakeout: () => void;
	}

	let { exercise, name, restTimerLength, canGroup, ongroup, ontakeout }: Props = $props();

	const uid = $props.id();

	let isOpen = $state(false);
	let restTimes = $derived(exercise.restsEachSet ? readSetRests(exercise) : [exercise.rest]);
	let hasNoRestTime = $derived(restTimes.every((typed) => typed.trim() === ''));

	const isSeconds = (typed: string) => /^\d+$/.test(typed.trim());

	/** Such as "1:30". Nothing while what's typed isn't a number of seconds. */
	const asMinutes = (typed: string) => (isSeconds(typed) ? formatCountdown(Number(typed)) : '');

	/** What's set, to show while closed. */
	let summary = $derived.by(() => {
		const lines: string[] = [];
		if (!hasNoRestTime) {
			const seconds = restTimes.map(Number);
			lines.push(
				restTimes.every(isSeconds)
					? describeRestTime(exercise.restsEachSet ? seconds : seconds[0])
					: `Rest: ${restTimes.join(', ')}`
			);
		}
		if (exercise.note.trim() !== '') lines.push(`Note: ${exercise.note}`);
		return lines;
	});
</script>

<div class="extras">
	<Button
		variant="outlined"
		aria-label="Note, rest and superset: {name}"
		aria-expanded={isOpen}
		aria-describedby={!isOpen && summary.length > 0 ? `${uid}-summary` : undefined}
		data-extras={exercise.id}
		onclick={() => (isOpen = !isOpen)}
	>
		Note, rest and superset
	</Button>

	{#if !isOpen && summary.length > 0}
		<div id="{uid}-summary" class="summary">
			{#each summary as line, index (index)}
				<p>{line}</p>
			{/each}
		</div>
	{/if}

	{#if isOpen}
		<div class="note">
			<label for="{uid}-note">Note</label>
			<textarea id="{uid}-note" rows="2" aria-label="Note for {name}" bind:value={exercise.note}
			></textarea>
		</div>

		<div>
			<label class="each">
				<input
					type="checkbox"
					aria-label="A different rest time for each set: {name}"
					checked={exercise.restsEachSet}
					onchange={(event) => setRestsEachSet(exercise, event.currentTarget.checked)}
				/>
				A different rest time for each set
			</label>
			{#if exercise.restsEachSet}
				{#each restTimes.slice(0, MOST_REST_FIELDS) as typed, setIndex (setIndex)}
					<TextField
						variant="row"
						label="Rest in seconds after set {setIndex + 1}"
						aria-label="Rest in seconds after set {setIndex + 1}: {name}"
						inputmode="numeric"
						autocomplete="off"
						unit={asMinutes(typed)}
						value={typed}
						oninput={(event) => changeSetRest(exercise, setIndex, event.currentTarget.value)}
					/>
				{/each}
			{:else}
				<TextField
					variant="row"
					label="Rest in seconds"
					aria-label="Rest in seconds: {name}"
					inputmode="numeric"
					autocomplete="off"
					unit={asMinutes(exercise.rest)}
					bind:value={exercise.rest}
				/>
			{/if}
			{#if hasNoRestTime}
				<p class="quiet">
					{restTimerLength === null
						? 'Your setup has no rest timer.'
						: `Left empty, your setup's rest timer is used: ${formatCountdown(restTimerLength)}.`}
				</p>
			{/if}
		</div>

		{#if canGroup}
			<Button
				variant="soft"
				aria-label="Superset with next: {name}"
				data-superset-control={exercise.id}
				onclick={ongroup}
			>
				Superset with next
			</Button>
		{/if}
		{#if exercise.superset !== undefined}
			<Button
				variant="soft"
				aria-label="Take out of superset: {name}"
				data-superset-control={exercise.id}
				onclick={ontakeout}
			>
				Take out of superset
			</Button>
		{/if}
	{/if}
</div>

<style>
	.extras {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin-bottom: var(--space-2);
	}

	p {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.summary,
	.quiet {
		color: var(--color-quiet);
		font-size: var(--text-second);
	}

	/* A long note is cut to one line, as this is only a summary. */
	.summary p {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.note {
		display: flex;
		flex-direction: column;
		gap: var(--space-1-5);
	}

	.note label {
		font-size: var(--text-label);
		font-weight: 600;
	}

	textarea {
		width: 100%;
		min-height: var(--tap);
		padding: var(--space-3) var(--space-3-5);
		border: 1.5px solid var(--color-field);
		border-radius: var(--radius-input);
		background: var(--color-track);
		color: var(--color-text);
		font: inherit;
		font-size: var(--text-section);
		resize: vertical;
	}

	.each {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--tap);
		cursor: pointer;
	}

	.each input {
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		margin: 0;
		accent-color: var(--color-main);
	}
</style>
