<!-- One dumbbell, with `number` written on both heads. LoadPicture captions it. -->
<script lang="ts">
	let { number }: { number: string } = $props();
</script>

<div class="dumbbell" aria-hidden="true">
	<span class="head">{number}</span>
	<span class="handle"></span>
	<span class="head">{number}</span>
</div>

<style>
	.dumbbell {
		display: flex;
		align-items: center;
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 76px;
		height: 100px;
		border-radius: 14px;
		background: var(--color-text);
		color: var(--color-card);
		font-family: var(--font-title);
		font-size: 24px;
		font-stretch: 62%;
		font-variant-numeric: tabular-nums;
		font-weight: 800;
		line-height: 1;
	}

	.handle {
		width: 64px;
		height: 14px;
		background: var(--color-steel);
	}
</style>
