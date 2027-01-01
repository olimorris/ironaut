<!-- The icons the shared parts use. It says nothing to screen readers, so what it's on needs a name. -->
<script lang="ts" module>
	/** Drawn on a 24 x 24 grid. */
	const PATHS = {
		today:
			'M7 5h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3ZM8 3v4M16 3v4M4 10h16',
		workouts: 'M6.5 6.5v11M3 9.5v5M17.5 6.5v11M21 9.5v5M6.5 12h11',
		settings:
			'M4 7h10M18 7h2M4 17h2M10 17h10M18 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM10 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
		plus: 'M12 5v14M5 12h14',
		minus: 'M5 12h14',
		check: 'm5 12.5 4.5 4.5L19 7.5',
		close: 'm6 6 12 12M18 6 6 18',
		left: 'm15 5-7 7 7 7',
		right: 'm9 5 7 7-7 7',
		up: 'm5 15 7-7 7 7',
		down: 'm5 9 7 7 7-7',
		search: 'M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM16 16l4 4',
		bin: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13',
		warning: 'M12 4 2.8 19.5h18.4L12 4ZM12 10v4.5M12 17v.01'
	};

	/** The ones drawn heavier than the rest. */
	const WEIGHTS: Partial<Record<IconName, number>> = {
		plus: 2.4,
		minus: 2.4,
		check: 2.6
	};

	export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
	let { name, size = 24 }: { name: IconName; size?: number } = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width={WEIGHTS[name] ?? 2}
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
>
	<path d={PATHS[name]} />
</svg>

<style>
	svg {
		flex: none;
	}
</style>
