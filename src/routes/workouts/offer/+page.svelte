<!--
	The offer to save a finished workout to the setup. It isn't part of the Workouts page, because
	`Connection.svelte` loads that again in the background, which could lose a typed name.
-->
<script lang="ts">
	import { page } from '$app/state';
	import OfferScreen from './OfferScreen.svelte';
</script>

{#key page.url.search}
	<OfferScreen id={page.url.searchParams.get('id')} />
{/key}
