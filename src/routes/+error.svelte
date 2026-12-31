<script lang="ts">
	import { page } from '$app/state';
	import Button from '#lib/ui/Button.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
</script>

<!-- With no connection, the layout shows `OfflinePage` in place of this. -->
<svelte:head>
	<title>{page.status} · Ironaut</title>
</svelte:head>

<PageHeader title={String(page.status)} />
<p>{page.error?.message}</p>
<div><Button size="large" href="/">Go to Today</Button></div>

<style>
	p {
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
