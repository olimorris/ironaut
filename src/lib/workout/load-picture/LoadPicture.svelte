<!--
	One end of a loaded barbell, with the plates on each side written under it. It only draws the load
	it's given: the caller works out the plates with `platesPerSide` (see the ADR for T136).

	The bar starts at the component's left edge, so a screen can run it off its own edge.
-->
<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import type { TransitionConfig } from 'svelte/transition';
	import type { PlatesPerSide } from '#lib/equipment/plates.ts';
	import { fieldNumber, formatKg, type WeightUnit } from '#lib/weight.ts';
	import { plateLook, type PictureSize } from './plate-looks.ts';

	let {
		weightKg,
		unit,
		size,
		platesPerSide
	}: {
		/** The whole weight, bar included. */
		weightKg: number;
		unit: WeightUnit;
		size: PictureSize;
		platesPerSide: PlatesPerSide;
	} = $props();

	const SLIDE_MS = 220;

	/** Null when the plates can't make the weight. */
	let plates = $derived.by(() => {
		if ('cannotBeMade' in platesPerSide) return null;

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

	let caption = $derived.by(() => {
		if (!plates?.length) return 'Empty bar';
		return `${plates.map((plate) => plate.number).join(' + ')} each side`;
	});

	/** Brings a plate in from the end of the bar. Svelte skips it when the picture is first drawn. */
	const slideOn: (plate: Element) => TransitionConfig = () => ({
		duration: prefersReducedMotion.current ? 0 : SLIDE_MS,
		css: (_, left) => `translate: calc(var(--end-length) * ${left})`
	});
</script>

<div class="load-picture {size}">
	{#if plates}
		<div class="barbell" aria-hidden="true">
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
		<p class="caption">{caption}</p>
	{:else}
		<p class="cannot-be-made">Your plates can't make {formatKg(weightKg, unit)}</p>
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
