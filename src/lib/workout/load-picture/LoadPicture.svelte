<!--
	The load for a weight, drawn to suit the equipment, with a caption under it. It only draws the load
	it's given: for a barbell, the caller works out the plates with `platesPerSide` (see the ADR for
	T136).

	- Barbell: one end of the bar, with the plates on each side written under it. The bar starts at the
	  component's left edge, so a screen can run it off its own edge.
	- Dumbbell: one dumbbell.
	- Machine or cable: the weight stack.
	- Anything else: a caption alone.

	Only the barbell has a small version. The others look the same at either `size`.

	A screen can turn the barbell round with `barRunsOffRight`, and have the caption name the exercise
	with `captionLead`.
-->
<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import type { TransitionConfig } from 'svelte/transition';
	import type { PlatesPerSide } from '#lib/equipment/plates.ts';
	import { isSameWeight } from '#lib/rules/available-weights.ts';
	import { fieldNumber, formatKg, type WeightUnit } from '#lib/weight.ts';
	import Dumbbell from './Dumbbell.svelte';
	import { plateLook, type PictureSize } from './plate-looks.ts';
	import WeightStack from './WeightStack.svelte';

	let {
		weightKg,
		unit,
		size,
		equipment,
		platesPerSide,
		weightsKg = [],
		barRunsOffRight = false,
		captionLead
	}: {
		/** The whole weight, bar included. For a dumbbell, the weight of one. */
		weightKg: number;
		unit: WeightUnit;
		size: PictureSize;
		/** An `EquipmentType`. Left out, it's a barbell if there are `platesPerSide`. */
		equipment?: string;
		/** For a barbell. */
		platesPerSide?: PlatesPerSide;
		/** Every weight a machine or cable can be set to, lightest first, as `weightsOf` gives them. */
		weightsKg?: readonly number[];
		/**
		 * Mirrors the barbell, so that the bar runs to the component's right edge, with the heaviest
		 * plate still next to the collar.
		 */
		barRunsOffRight?: boolean;
		/** Starts the caption, such as "Deadlift first,". A message about the load stays as it is. */
		captionLead?: string;
	} = $props();

	const SLIDE_MS = 220;

	let type = $derived(equipment ?? (platesPerSide ? 'barbell' : undefined));

	/** Null when there are no plates to draw: none were given, or they can't make the weight. */
	let plates = $derived.by(() => {
		if (!platesPerSide || 'cannotBeMade' in platesPerSide) return null;

		const { platesPerSideKg } = platesPerSide;
		return platesPerSideKg.map((kg, index) => {
			// "The second 15" stays the same plate when others are added, so only new ones slide on.
			const sameSizeBefore = platesPerSideKg.slice(0, index).filter((other) => other === kg).length;
			return {
				key: `${kg}:${sameSizeBefore}`,
				number: String(fieldNumber(kg, unit)),
				...plateLook(kg, size)
			};
		});
	});

	let hasStack = $derived((type === 'machine' || type === 'cable') && weightsKg.length > 0);
	/** -1 when the stack can't be set to the weight. */
	let pinnedIndex = $derived(weightsKg.findIndex((kg) => isSameWeight(kg, weightKg)));

	let barbellCaption = $derived.by(() => {
		if (!plates?.length) return 'Empty bar';
		return `${plates.map((plate) => plate.number).join(' + ')} each side`;
	});

	/** The load in words, after the `captionLead` if there is one. */
	function writeCaption(load: string): string {
		if (captionLead === undefined) return load;
		return `${captionLead} ${load.charAt(0).toLowerCase()}${load.slice(1)}`;
	}

	/** Brings a plate in from the end of the bar. Svelte skips it when the picture is first drawn. */
	const slideOn: (plate: Element) => TransitionConfig = () => ({
		duration: prefersReducedMotion.current ? 0 : SLIDE_MS,
		css: (_, left) => `translate: calc(var(--end-length) * ${barRunsOffRight ? -left : left})`
	});
</script>

<div class="load-picture {size}">
	{#if type === 'barbell' && plates}
		<div class={['barbell', { mirrored: barRunsOffRight }]} aria-hidden="true">
			<span class="bar before-collar"></span>
			<span class="collar"></span>
			{#each plates as plate (plate.key)}
				<span
					class={['plate', { pale: plate.isPale, narrow: plate.widthPx < 20 }]}
					style:width="{plate.widthPx}px"
					style:height="{plate.heightPx}px"
					style:background="var({plate.colourToken})"
					in:slideOn
				>
					{#if plate.numberToken}
						<!-- More than two characters don't fit across a plate, so they're turned. -->
						<span
							class={['number', { turned: plate.number.length > 2 }]}
							style:color="var({plate.numberToken})"
						>
							{plate.number}
						</span>
					{/if}
				</span>
			{/each}
			<span class="bar after-plates"></span>
		</div>
		<p class="caption">{writeCaption(barbellCaption)}</p>
	{:else if type === 'barbell' && platesPerSide}
		<p class="cannot-be-made">Your plates can't make {formatKg(weightKg, unit)}</p>
	{:else if type === 'dumbbell'}
		<Dumbbell number={String(fieldNumber(weightKg, unit))} />
		<p class="caption">{writeCaption(`${formatKg(weightKg, unit)} in each hand`)}</p>
	{:else if type === 'bodyweight'}
		<p class="caption">{writeCaption('Bodyweight')}</p>
	{:else if hasStack && pinnedIndex >= 0}
		<WeightStack plateCount={weightsKg.length} {pinnedIndex} />
		<p class="caption">{writeCaption(`Pin at ${formatKg(weightKg, unit)}`)}</p>
	{:else if hasStack}
		<p class="cannot-be-made">This stack can't be set to {formatKg(weightKg, unit)}</p>
	{:else}
		<p class="caption">{writeCaption(formatKg(weightKg, unit))}</p>
	{/if}
</div>

<style>
	.large {
		--picture-height: 112px;
		--start-length: 74px;
		--end-length: 54px;
		--bar-thickness: 12px;
		--collar-width: 9px;
		--collar-height: 34px;
		--plate-gap: 3px;
		--plate-corners: 6px;
	}

	.small {
		--picture-height: 58px;
		--start-length: 34px;
		--end-length: 26px;
		--bar-thickness: 8px;
		--collar-width: 6px;
		--collar-height: 20px;
		--plate-gap: 2px;
		--plate-corners: 4px;
	}

	.barbell {
		display: flex;
		align-items: center;
		height: var(--picture-height);
	}

	/* On a narrow screen with many plates, the bar gets shorter so that every plate still shows. */
	.bar {
		flex: 0 1 auto;
		height: var(--bar-thickness);
		background: var(--color-steel);
	}

	.before-collar {
		width: var(--start-length);
	}

	.after-plates {
		width: var(--end-length);
	}

	.collar,
	.plate {
		flex: none;
		margin-right: var(--plate-gap);
	}

	.collar {
		width: var(--collar-width);
		height: var(--collar-height);
		background: var(--color-steel);
	}

	/* The same parts from right to left. The numbers on the plates aren't turned round. */
	.mirrored {
		flex-direction: row-reverse;
	}

	.mirrored .collar,
	.mirrored .plate {
		margin: 0 0 0 var(--plate-gap);
	}

	/* The bar takes whatever room there is up to the right edge. */
	.mirrored .before-collar {
		flex: 1 1 0;
		width: auto;
		min-width: 1.5rem;
	}

	.plate {
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: var(--plate-corners);
	}

	.pale {
		outline: 1px solid var(--color-steel);
		outline-offset: -1px;
	}

	/*
	 * In px because the plates are. The 10 kg plate's number has less than 4.5:1, so it has to be at
	 * least 18.66px and bold (docs/style-guide.md, section 2).
	 */
	.number {
		font-family: 'Archivo Variable', var(--font);
		font-size: 19px;
		font-stretch: 62%;
		font-variant-numeric: tabular-nums;
		font-weight: 800;
		line-height: 1;
	}

	.turned {
		writing-mode: sideways-lr;
	}

	/* Only plates under 10 kg are narrow, so the 10 kg plate's number keeps its size. */
	.narrow .turned {
		font-size: 14px;
	}

	p {
		margin: 0;
	}

	.caption {
		margin-top: var(--space-2);
		color: var(--color-quiet);
		font-size: var(--text-label);
		font-variant-numeric: tabular-nums;
	}
</style>
