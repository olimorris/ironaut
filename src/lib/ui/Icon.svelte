<!-- The icons the shared parts use. It says nothing to screen readers, so what it's on needs a name. -->
<script lang="ts" module>
	/** Drawn on a 24 x 24 grid. */
	const PATHS = {
		today:
			'M7 5h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3ZM8 3v4M16 3v4M4 10h16',
		clock: 'M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0ZM12 7.5V12l3 2',
		barbell: 'M2 12h20M6 7v10M9 5v14M15 5v14M18 7v10',
		lines: 'M5 7h14M5 12h14M5 17h9',
		sliders:
			'M4 7h9M18 7h2M4 17h2M11 17h9M18 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM11 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
		plus: 'M12 5v14M5 12h14',
		minus: 'M5 12h14',
		check: 'm5 12.5 4.5 4.5L19 7.5',
		close: 'm6 6 12 12M18 6 6 18',
		left: 'm15 5-7 7 7 7',
		right: 'm9 5 7 7-7 7',
		up: 'm5 15 7-7 7 7',
		down: 'm5 9 7 7 7-7',
		more: 'M5 12h.01M12 12h.01M19 12h.01',
		pin: 'M9 4h6l-1 6 3 3.5H7L10 10 9 4ZM12 13.5V20',
		search: 'M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM16 16l4 4',
		bin: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13',
		warning: 'M12 4 2.8 19.5h18.4L12 4ZM12 10v4.5M12 17v.01',
		undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
		options: 'M4 7h10M18 7h2M16 5v4M4 17h2M10 17h10M8 15v4',
		finish: 'M5 21V4h13l-3 4.5 3 4.5H5'
	};

	/** The ones drawn heavier than the rest. */
	const WEIGHTS: Partial<Record<IconName, number>> = {
		barbell: 2.2,
		plus: 2.4,
		minus: 2.4,
		check: 2.6,
		more: 3.2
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
