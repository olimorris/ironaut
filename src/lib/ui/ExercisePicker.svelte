<!--
	A search box over a list of exercises. It only searches the list it's given, so it works without a
	connection. Hidden exercises are left out.
-->
<script lang="ts" module>
	import type { Exercise } from '../exercises/index.ts';

	export interface PickableExercise extends Exercise {
		readonly isCustom: boolean;
		readonly isHidden: boolean;
	}

	/** A muscle or equipment type as it's shown, such as "Front delts" for `front-delts`. */
	export function toLabel(value: string): string {
		return value.charAt(0).toUpperCase() + value.slice(1).replaceAll('-', ' ');
	}
</script>

<script lang="ts" generics="Item extends PickableExercise">
	import type { Snippet } from 'svelte';
	import { matchesQuery } from '../exercises/index.ts';
	import Button from './Button.svelte';
	import Card from './Card.svelte';
	import ListRow from './ListRow.svelte';
	import TextField from './TextField.svelte';

	interface Props {
		/** In the order they're listed. */
		exercises: readonly Item[];
		query?: string;
		/** Makes each exercise a button. */
		onpick?: (exercise: Item) => void;
		/** What's at the end of each exercise's row. */
		end?: Snippet<[Item]>;
		/** Offers to add an exercise when the search finds nothing. It's given what was typed. */
		onadd?: (name: string) => void;
	}

	let { exercises, query = $bindable(''), onpick, end: exerciseEnd, onadd }: Props = $props();

	let found = $derived(
		exercises.filter((exercise) => !exercise.isHidden && matchesQuery(exercise, query))
	);
	let typedName = $derived(query.trim());
	let countText = $derived(found.length === 1 ? '1 exercise' : `${found.length} exercises`);

	const describe = ({ equipment, mainMuscles }: Item) =>
		`${toLabel(equipment)} · ${mainMuscles.map(toLabel).join(', ')}`;

	function otherMuscles({ secondaryMuscles }: Item): string[] {
		if (secondaryMuscles.length === 0) return [];
		const names = secondaryMuscles.map(toLabel).join(', ');
		return [`Also ${names.toLowerCase()}`];
	}
</script>

<!-- `Panel` looks for this. -->
<div class="picker" data-exercise-picker>
	<div class="search">
		<TextField
			variant="search"
			type="search"
			label="Search exercises"
			placeholder="Name, muscle or equipment"
			autocomplete="off"
			bind:value={query}
		/>
	</div>
	<p class="visually-hidden" role="status">{countText}</p>

	{#if found.length > 0}
		<Card as="ul" rows>
			{#each found as exercise (exercise.id)}
				<li>
					<ListRow
						title={exercise.name}
						detail={describe(exercise)}
						lines={otherMuscles(exercise)}
						onclick={onpick && (() => onpick(exercise))}
					>
						{#snippet end()}
							{@render rowEnd(exercise)}
						{/snippet}
					</ListRow>
				</li>
			{/each}
		</Card>
	{:else}
		<Card class="nothing">
			<p class="type-body">No exercises found.</p>
			{#if onadd && typedName}
				<Button variant="soft" size="large" onclick={() => onadd(typedName)}>
					Add “{typedName}”
				</Button>
			{/if}
		</Card>
	{/if}
</div>

{#snippet rowEnd(exercise: Item)}
	{#if exercise.isCustom}
		<span class="tag">Custom</span>
	{/if}
	{@render exerciseEnd?.(exercise)}
{/snippet}

<style>
	.picker {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	.search {
		display: flex;
	}

	p {
		margin: 0;
	}

	.picker :global(.nothing) {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		/* What was typed can be one long word. */
		overflow-wrap: anywhere;
	}

	.picker :global(.nothing p) {
		color: var(--color-quiet);
	}

	.tag {
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-tag);
		background: var(--color-tint);
		color: var(--color-main);
		font-size: var(--text-tiny);
		font-weight: 700;
	}
</style>
