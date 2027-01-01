<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
</script>

<svelte:head>
	<title>Offline - Ironaut</title>
</svelte:head>

<!-- Only seen by someone who types in this address. -->
<PageHeader title="Offline" />
<p>Ironaut opens from this page when there's no connection.</p>
<div><Button href="/">Go to Today</Button></div>
