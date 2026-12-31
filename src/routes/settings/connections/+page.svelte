<script lang="ts">
	import { tick } from 'svelte';
	import { applyAction, enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import Screen from './Screen.svelte';
	import { exactly, recently } from './when.ts';

	let { data } = $props();

	type Connection = (typeof data)['connections'][number];

	/** The one the panel asks about. It's kept while the panel closes. */
	let chosen = $state.raw<Connection>();
	let isAsking = $state(false);
	let isSending = $state(false);
	/** Shown in the panel, because it covers everything else. */
	let hasFailed = $state(false);

	/** What just happened, read out by screen readers. */
	let status = $state('');
	let heading: HTMLElement;

	function ask(connection: Connection) {
		chosen = connection;
		hasFailed = false;
		status = '';
		isAsking = true;
	}

	const disconnect = ({ appName }: Connection) =>
		enhance(() => {
			isSending = true;
			hasFailed = false;
			return async ({ result }) => {
				isSending = false;
				if (result.type === 'error') {
					hasFailed = true;
					return;
				}
				isAsking = false;
				if (result.type === 'redirect') {
					await applyAction(result);
					return;
				}
				await refreshAll();
				const isDone = result.type === 'success';
				status = isDone
					? `${appName} is disconnected.`
					: `${appName} had already been disconnected.`;
				await tick();
				// The button that was pressed has gone, and the focus with it.
				heading.focus();
			};
		});

	const describe = ({ accessLevel, createdAt, lastUsedAt }: Connection) => [
		accessLevel,
		`Added ${exactly(createdAt)}`,
		`Last used ${recently(lastUsedAt, data.now)}`
	];
</script>

<svelte:head>
	<title>Connections - Ironaut</title>
</svelte:head>

<Screen title="Connections" back={{ href: '/settings', label: 'Back to settings' }}>
	<p class="status" role="status">{status}</p>

	<section>
		<h2 tabindex="-1" bind:this={heading}>
			{data.connections.length > 0 ? 'Connected apps' : 'Nothing is connected'}
		</h2>
		{#if data.connections.length > 0}
			<p>Disconnect anything you don't use or don't recognise.</p>
			<Card as="ul" rows aria-label="Connected apps">
				{#each data.connections as connection (connection.id)}
					<li>
						<ListRow title={connection.appName} lines={describe(connection)}>
							{#snippet end()}
								<Button
									variant="outlined"
									aria-haspopup="dialog"
									aria-label="Disconnect {connection.appName}, added {exactly(
										connection.createdAt
									)}"
									onclick={() => ask(connection)}
								>
									Disconnect
								</Button>
							{/snippet}
						</ListRow>
					</li>
				{/each}
			</Card>
			<p class="quiet">
				Signing out doesn't disconnect these. Changing or resetting your password disconnects them
				all.
			</p>
		{/if}
	</section>

	<section>
		<h2>Connect Claude</h2>
		{#if data.mcpAddress}
			<p>In Claude, add a custom connector with this address:</p>
			<Card><code>{data.mcpAddress}</code></Card>
			<p class="quiet">
				Claude then sends you here to sign in and choose what it can do. It has to be able to reach
				this address over the internet.
			</p>
		{:else}
			<p>
				Connecting apps is off, because <code>ORIGIN</code> isn't set on the server. Whoever runs this
				Ironaut can turn it on.
			</p>
		{/if}
	</section>
</Screen>

<Panel
	bind:open={isAsking}
	title="Disconnect {chosen?.appName}?"
	detail={chosen && `Added ${exactly(chosen.createdAt)}`}
>
	{#if chosen}
		<p>
			It won't be able to use your Ironaut data any more. To use it again, you have to connect it
			again.
		</p>
		{#if hasFailed}
			<WarningBox title="{chosen.appName} hasn't been disconnected" role="alert">
				Check your connection, then try again.
			</WarningBox>
		{/if}
		<form method="POST" action="?/disconnect" {@attach disconnect(chosen)}>
			<input type="hidden" name="id" value={chosen.id} />
			<Button variant="outlined" size="large" onclick={() => (isAsking = false)}>Cancel</Button>
			<Button type="submit" variant="delete" size="large" disabled={isSending}>Disconnect</Button>
		</form>
	{/if}
</Panel>

<style>
	.status {
		font-weight: 600;
	}

	/* Hidden from sight only, because screen readers have to know about it before it changes. */
	.status:empty {
		position: absolute;
	}

	li {
		min-width: 0;
	}

	code {
		overflow-wrap: anywhere;
	}

	form {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-2);
	}

	p {
		margin: 0;
	}
</style>
