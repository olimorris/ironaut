<!-- The Appearance choice: Light, Dark or Match device. It takes effect as soon as it's picked. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { readAppearance, setAppearance, type Appearance } from './appearance.ts';
	import Switch from './Switch.svelte';

	/** Unknown on the server, so nothing is selected until the page has loaded. */
	let appearance = $state<Appearance>();

	onMount(() => {
		appearance = readAppearance();
	});
</script>

<Switch
	label="Appearance"
	options={[
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' },
		{ value: 'device', label: 'Match device' }
	]}
	bind:value={appearance}
	onchange={setAppearance}
/>
