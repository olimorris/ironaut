<script lang="ts">
	import { tick } from 'svelte';
	import { applyAction, enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import Screen from './Screen.svelte';
	import { exactly, recently } from './when.ts';

	let { data } = $props();

	type Connection = (typeof data)['connections'][number];
	type Key = (typeof data)['keys'][number];
	type AddedApp = (typeof data)['addedApps'][number];

	/** Something the panel asks about ending. */
	interface Ending {
		kind: 'app' | 'added' | 'key';
		id: string;
		name: string;
		createdAt: Date;
	}

	/** What's said about ending each kind. */
	const WORDS = {
		app: {
			action: '?/disconnect',
			button: 'Disconnect',
			ended: 'disconnected',
			howToUndo: 'To use it again, you have to connect it again.'
		},
		added: {
			action: '?/removeApp',
			button: 'Remove',
			ended: 'removed',
			howToUndo:
				"This can't be undone. To use it again, you have to add it again and enter a new ID and secret."
		},
		key: {
			action: '?/revokeKey',
			button: 'Revoke',
			ended: 'revoked',
			howToUndo: "This can't be undone. To use the tool again, you have to make a new key."
		}
	};

	/** What the panel asks about. It's kept while the panel closes. */
	let chosen = $state.raw<Ending>();
	let words = $derived(WORDS[chosen?.kind ?? 'app']);
	let isAsking = $state(false);
	let isSending = $state(false);
	/** Shown in the panel, because it covers everything else. */
	let hasFailed = $state(false);

	/** What just happened, read out by screen readers. */
	let status = $state('');
	const headings: Partial<Record<Ending['kind'], HTMLElement>> = $state({});

	let appsHeading = $derived.by(() => {
		if (data.connections.length > 0) return 'Connected apps';
		return data.addedApps.length + data.keys.length > 0
			? 'No apps are connected'
			: 'Nothing is connected';
	});

	function ask(ending: Ending) {
		chosen = ending;
		hasFailed = false;
		status = '';
		isAsking = true;
	}

	const end = ({ kind, name }: Ending) =>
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
				const { ended } = WORDS[kind];
				const isDone = result.type === 'success';
				status = isDone ? `${name} is ${ended}.` : `${name} had already been ${ended}.`;
				await tick();
				// The button that was pressed has gone, and the focus with it.
				headings[kind]?.focus();
			};
		});

	const describe = ({ accessLevel, createdAt, lastUsedAt }: Connection | Key) => [
		accessLevel,
		`Added ${exactly(createdAt)}`,
		lastUsedAt ? `Last used ${recently(lastUsedAt, data.now)}` : 'Never used'
	];

	const describeAdded = (app: AddedApp) => [`Added ${exactly(app.createdAt)}`, stateOf(app)];

	function stateOf({ needsAddress, isConnected }: AddedApp) {
		if (needsAddress) return 'It still needs its redirect address';
		return isConnected ? 'Connected' : 'Not connected';
	}
</script>

<svelte:head>
	<title>Connections - Ironaut</title>
</svelte:head>

{#snippet endable(ending: Ending, lines: string[])}
	<ListRow title={ending.name} {lines}>
		{#snippet end()}
			<Button
				variant="outlined"
				aria-haspopup="dialog"
				aria-label="{WORDS[ending.kind].button} {ending.name}, added {exactly(ending.createdAt)}"
				onclick={() => ask(ending)}
			>
				{WORDS[ending.kind].button}
			</Button>
		{/snippet}
	</ListRow>
{/snippet}

<Screen title="Connections" back={{ href: '/settings', label: 'Back to settings' }}>
	<p class="status" role="status">{status}</p>

	<Card>
		<section>
			<h2 tabindex="-1" bind:this={headings.app}>{appsHeading}</h2>
			{#if data.connections.length > 0}
				<p>Disconnect anything you don't use or don't recognise.</p>
				<ul class="list" aria-label="Connected apps">
					{#each data.connections as connection (connection.id)}
						<li>
							{@render endable(
								{ ...connection, kind: 'app', name: connection.appName },
								describe(connection)
							)}
						</li>
					{/each}
				</ul>
				<p class="quiet">
					Signing out doesn't disconnect these. Changing or resetting your password disconnects them
					all.
				</p>
			{/if}
		</section>
	</Card>

	<Card>
		<section>
			<h2>Connect Claude, ChatGPT or Gemini</h2>
			{#if data.mcpAddress}
				<p>In the app, add a custom connector with this address:</p>
				<div class="mcp"><code>{data.mcpAddress}</code></div>
				<p class="quiet">
					The app then sends you here to sign in and choose what it can do. It has to be able to
					reach this address over the internet.
				</p>
			{:else}
				<p>
					Connecting apps is off, because <code>ORIGIN</code> isn't set on the server. Whoever runs this
					Ironaut can turn it on.
				</p>
			{/if}
		</section>
	</Card>

	<Card>
		<section>
			<h2 tabindex="-1" bind:this={headings.added}>Apps you added</h2>
			<p class="quiet">
				Any other app that connects to MCP servers with OAuth and lets you type in a client ID and
				secret.
			</p>
			{#if data.addedApps.length > 0}
				<ul class="list" aria-label="Apps you added">
					{#each data.addedApps as app (app.id)}
						<li class="added">
							{@render endable({ ...app, kind: 'added' }, describeAdded(app))}
							<a
								class="address"
								href={resolve('/settings/connections/apps/[id]', { id: app.id })}
								aria-label="{app.needsAddress
									? 'Add'
									: 'Change'} the redirect address of {app.name}"
							>
								{app.needsAddress ? 'Add its redirect address' : 'Change its redirect address'}
							</a>
						</li>
					{/each}
				</ul>
				<p class="quiet">
					Removing one ends its connections too. Changing or resetting your password removes them
					all.
				</p>
			{/if}
			<Button variant="soft" size="large" href="/settings/connections/new-app">
				Add another app
			</Button>
		</section>
	</Card>

	<Card>
		<section>
			<h2 tabindex="-1" bind:this={headings.key}>Keys</h2>
			<p>For agents that can't use a sign-in page, such as Claude Code and Codex.</p>
			{#if data.keys.length > 0}
				<ul class="list" aria-label="Keys">
					{#each data.keys as key (key.id)}
						<li>{@render endable({ ...key, kind: 'key' }, describe(key))}</li>
					{/each}
				</ul>
				<p class="quiet">
					Revoke any you don't use. Signing out doesn't revoke these. Changing or resetting your
					password revokes them all.
				</p>
			{:else}
				<p class="quiet">You have no keys.</p>
			{/if}
			<Button size="large" href="/settings/connections/new-key">Make a key</Button>
		</section>
	</Card>
</Screen>

<Panel
	bind:open={isAsking}
	title="{words.button} {chosen?.name}?"
	detail={chosen && `Added ${exactly(chosen.createdAt)}`}
>
	{#if chosen}
		<p>It won't be able to use your Ironaut data any more. {words.howToUndo}</p>
		{#if hasFailed}
			<WarningBox title="{chosen.name} hasn't been {words.ended}" role="alert">
				Check your connection, then try again.
			</WarningBox>
		{/if}
		<form method="POST" action={words.action} {@attach end(chosen)}>
			<input type="hidden" name="id" value={chosen.id} />
			<Button variant="outlined" size="large" onclick={() => (isAsking = false)}>Cancel</Button>
			<Button type="submit" variant="delete" size="large" disabled={isSending}>
				{words.button}
			</Button>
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

	/* The row's line would cut its link off from it. */
	.added :global(.row) {
		border-bottom: 0;
	}

	/* Only as wide as its words, and tall enough to tap. */
	.address {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
	}

	code {
		overflow-wrap: anywhere;
	}

	.mcp {
		padding: var(--space-3) var(--space-3-5);
		border-radius: var(--radius-input);
		background: var(--color-track);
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
