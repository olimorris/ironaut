<!-- A list whose items can be moved up and down, by touch or keyboard. -->
<script lang="ts" generics="Item extends { id: number }">
	import { tick, type Snippet } from 'svelte';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Icon from '#lib/ui/Icon.svelte';

	interface Props {
		items: Item[];
		/** What an item is called. Items that look alike need names that tell them apart. */
		nameOf: (item: Item, index: number) => string;
		onmove: (from: number, to: number) => void;
		row: Snippet<[Item, number]>;
		/** Buttons to show beside the ones that move an item. */
		actions?: Snippet<[Item, number]>;
	}

	let { items, nameOf, onmove, row, actions }: Props = $props();

	let list: HTMLOListElement;
	let announcement = $state('');

	async function move(from: number, to: number) {
		const item = items[from];
		const name = nameOf(item, from);
		const direction = to < from ? 'up' : 'down';
		onmove(from, to);
		announcement = `${name} moved to ${to + 1} of ${items.length}`;

		// Moving the elements drops the focus. At an end, the button pressed can't be used again.
		await tick();
		const buttons = [...list.querySelectorAll<HTMLButtonElement>(`[data-item="${item.id}"]`)];
		const usable = buttons.filter((button) => !button.disabled);
		(usable.find((button) => button.dataset.direction === direction) ?? usable[0])?.focus();
	}
</script>

<ol bind:this={list}>
	{#each items as item, index (item.id)}
		<li>
			<Card>
				{@render row(item, index)}
				<div class="buttons">
					<Button
						variant="round"
						label="Move {nameOf(item, index)} up"
						data-item={item.id}
						data-direction="up"
						disabled={index === 0}
						onclick={() => move(index, index - 1)}
					>
						<Icon name="up" />
					</Button>
					<Button
						variant="round"
						label="Move {nameOf(item, index)} down"
						data-item={item.id}
						data-direction="down"
						disabled={index === items.length - 1}
						onclick={() => move(index, index + 1)}
					>
						<Icon name="down" />
					</Button>
					{@render actions?.(item, index)}
				</div>
			</Card>
		</li>
	{/each}
</ol>
<p class="visually-hidden" role="status">{announcement}</p>

<style>
	ol {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
	}

	p {
		margin: 0;
	}
</style>
