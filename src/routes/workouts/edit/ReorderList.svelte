<!--
	A list whose items can be moved up and down, by touch or keyboard. Neighbouring items can be shown
	as a group.
-->
<script lang="ts" generics="Item extends { id: number }">
	import { tick, type Snippet } from 'svelte';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Icon from '#lib/ui/Icon.svelte';

	interface Props {
		items: Item[];
		/** What an item is called. Items that look alike need names that tell them apart. */
		nameOf: (item: Item, index: number) => string;
		/** `to` is a place up or down. Returns what to announce, if moving there isn't what happened. */
		onmove: (from: number, to: number) => string | void;
		/** Whether an item can be moved to `to`. Left out, it can be if the list has that place. */
		canMove?: (from: number, to: number) => boolean;
		/** Where an item is in its group, if it's in one. */
		groupOf?: (index: number) => { isFirst: boolean; isLast: boolean } | null;
		row: Snippet<[Item, number]>;
		/** Buttons to show beside the ones that move an item. */
		actions?: Snippet<[Item, number]>;
	}

	let {
		items,
		nameOf,
		onmove,
		canMove = (_, to) => to >= 0 && to < items.length,
		groupOf,
		row,
		actions
	}: Props = $props();

	let list: HTMLOListElement;
	let announcement = $state('');

	async function move(from: number, to: number) {
		const item = items[from];
		const name = nameOf(item, from);
		const direction = to < from ? 'up' : 'down';
		announcement = onmove(from, to) ?? `${name} moved to ${to + 1} of ${items.length}`;

		// Moving the elements drops the focus. At an end, the button pressed can't be used again.
		await tick();
		const buttons = [...list.querySelectorAll<HTMLButtonElement>(`[data-item="${item.id}"]`)];
		const usable = buttons.filter((button) => !button.disabled);
		(usable.find((button) => button.dataset.direction === direction) ?? usable[0])?.focus();
	}
</script>

<ol bind:this={list}>
	{#each items as item, index (item.id)}
		{const group = $derived(groupOf?.(index))}
		<li class={{ grouped: group, first: group?.isFirst, last: group?.isLast }}>
			<Card>
				{@render row(item, index)}
				<div class="buttons">
					<Button
						variant="round"
						label="Move {nameOf(item, index)} up"
						data-item={item.id}
						data-direction="up"
						disabled={!canMove(index, index - 1)}
						onclick={() => move(index, index - 1)}
					>
						<Icon name="up" />
					</Button>
					<Button
						variant="round"
						label="Move {nameOf(item, index)} down"
						data-item={item.id}
						data-direction="down"
						disabled={!canMove(index, index + 1)}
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

	/* A bar joins the items of one group, and stops short between two groups. */
	.grouped {
		position: relative;
	}

	.grouped::before {
		content: '';
		position: absolute;
		top: 0;
		bottom: calc(-1 * var(--gap-cards));
		/* Over the card's own padding, at the edge the card reaches. */
		left: calc(-1 * var(--section-bleed));
		width: 6px;
		background: var(--color-main);
	}

	.grouped.first::before {
		border-radius: 3px 3px 0 0;
	}

	.grouped.last::before {
		bottom: 0;
		border-radius: 0 0 3px 3px;
	}

	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
	}

	p {
		margin: 0;
	}

	/* A desktop's cards have rounded corners, so the bar goes beside them. */
	@media (min-width: 768px) {
		:global(:where(:root:not([data-layout='split']))) .grouped {
			padding-left: var(--space-3);
		}
	}
</style>
