<script lang="ts">
	import { flushSync } from 'svelte';
	import KeyForm from './KeyForm.svelte';
	import NewKey from './NewKey.svelte';

	let { data, form } = $props();

	/** The key that was shown when the page was left. Browsers can bring a page back as it was. */
	let hiddenKeyId = $state<string>();
	let made = $derived(form?.made?.id === hiddenKeyId ? undefined : form?.made);
	let refused = $derived(form?.problems && form);
</script>

<svelte:head>
	<title>{made ? 'Your new key' : 'Make a key'} - Ironaut</title>
</svelte:head>

<svelte:window onpagehide={() => flushSync(() => (hiddenKeyId = form?.made?.id))} />

{#if made}
	<NewKey {...made} mcpAddress={data.mcpAddress} requestOrigin={data.requestOrigin} />
{:else}
	<KeyForm {...data} {refused} />
{/if}
