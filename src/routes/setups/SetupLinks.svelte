<!-- The pages that open from Setup. They're there without a connection too. -->
<script lang="ts">
	import Card from '#lib/ui/Card.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
</script>

<Card rows>
	<ListRow title="Workouts" href="/workouts" />
	<ListRow title="Settings" href="/settings" />
</Card>
