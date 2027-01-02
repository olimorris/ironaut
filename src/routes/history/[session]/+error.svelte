<!-- The server doesn't have a workout until one of its sets has been sent, but this device might. -->
<script lang="ts">
	import { page } from '$app/state';
	import Button from '#lib/ui/Button.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import SavedHistoryWorkout from '../SavedHistoryWorkout.svelte';
</script>

{#snippet errorPage()}
	<PageHeader title={String(page.status)} />
	<p>{page.error?.message}</p>
	<div><Button variant="soft" size="large" href="/">Go to Today</Button></div>
{/snippet}

<svelte:head>
	<title>{page.status} - Ironaut</title>
</svelte:head>

{#if page.status === 404}
	<SavedHistoryWorkout
		sessionId={page.params.session ?? ''}
		filterId={page.url.searchParams.get('exercise')}
		otherwise={errorPage}
	/>
{:else}
	{@render errorPage()}
{/if}

<style>
	p {
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
