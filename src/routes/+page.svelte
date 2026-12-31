<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
</script>

<svelte:head>
	<title>Ironaut</title>
</svelte:head>

<h1>Ironaut</h1>

<!-- A full page load, so that nothing of theirs stays in the browser's memory. -->
<form method="POST" action="?/signOut">
	<Button type="submit" variant="outlined">Sign out</Button>
</form>
