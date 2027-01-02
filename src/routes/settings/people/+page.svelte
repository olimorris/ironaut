<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { applyAction, enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import Message, { type Shown } from '#lib/ui/Message.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import InviteLink from './InviteLink.svelte';
	import { takeRemoved } from './just-removed.ts';
	import { dateOf, timeOf } from './when.ts';

	let { data, form } = $props();

	const uid = $props.id();

	const ALREADY_STOPPED = 'That link had already stopped working.';

	/** The link just made, until it's used or cancelled. */
	let made = $derived(
		form?.made && data.invites.some(({ id }) => id === form.made.id) ? form.made : undefined
	);

	/** Without JavaScript, it starts from the reply to the form. */
	let message = $derived<Shown | null>(form?.alreadyStopped ? { text: ALREADY_STOPPED } : null);

	let invitesHeading: HTMLElement;
	let madeHeading = $state<HTMLElement>();

	onMount(() => {
		const username = takeRemoved();
		if (username) say({ text: `${username} was removed, with all their data.` });
	});

	function personDetail({ id, createdAt }: (typeof data.people)[number]) {
		const joined = `Joined ${dateOf(createdAt, data.now)}`;
		return id === data.adminId ? `You, the admin. ${joined}` : joined;
	}

	/** Clears the last message first, so that the same words twice are announced twice. */
	async function say(next: Shown) {
		message = null;
		await tick();
		message = next;
	}

	const makeLink = enhance(() => {
		message = null;
		return async ({ result, update }) => {
			// Only an error from the server has a status.
			if (result.type === 'error' && result.status === undefined) {
				return say({
					text: "The link wasn't made. Check your connection, then try again.",
					problem: true
				});
			}
			await update();
			await tick();
			madeHeading?.focus();
		};
	});

	const cancelLink = () =>
		enhance(() => {
			message = null;
			return async ({ result }) => {
				if (result.type === 'error' && result.status === undefined) {
					return say({
						text: "The link wasn't cancelled. Check your connection, then try again.",
						problem: true
					});
				}
				if (result.type === 'error' || result.type === 'redirect') return applyAction(result);

				// Not `update`, which would take a link that was just made off the screen.
				await refreshAll();
				const cancelled = result.type === 'success';
				await say({ text: cancelled ? 'Link cancelled. It no longer works.' : ALREADY_STOPPED });
				// The button that was pressed has gone, and the focus with it.
				invitesHeading.focus();
			};
		});
</script>

<svelte:head>
	<title>People - Ironaut</title>
</svelte:head>

<PageHeader title="People">
	{#snippet back()}
		<Button variant="round" href="/settings" label="Back to settings">
			<Icon name="left" size={22} />
		</Button>
	{/snippet}
</PageHeader>

<Card as="section" class="invite">
	{#if made}
		<h2 tabindex="-1" bind:this={madeHeading}>Your new invite link</h2>
		<p>
			Copy it now, because it's only shown once. It works once, and expires {timeOf(
				made.expiresAt,
				data.now
			)}.
		</p>
		<InviteLink link={made.link} />
	{:else}
		<p>
			Each person has their own setup and history that nobody else can see. An invite link works
			once and lasts {data.inviteDays} days.
		</p>
	{/if}

	<form method="POST" action="?/invite" {@attach makeLink}>
		<Button type="submit" variant={made ? 'soft' : 'filled'} size="large">
			{made ? 'Make another link' : 'Make an invite link'}
		</Button>
	</form>
</Card>

<Card>
	<section>
		<h2 id="{uid}-people">Accounts</h2>
		<ul aria-labelledby="{uid}-people">
			{#each data.people as person (person.id)}
				<li>
					<ListRow title={person.username} detail={personDetail(person)}>
						{#snippet end()}
							{#if person.id !== data.adminId}
								<Button
									variant="outlined"
									href={`/settings/people/${person.id}/remove` as '/settings/people/[id]/remove'}
									aria-label="Remove {person.username}"
								>
									Remove
								</Button>
							{/if}
						{/snippet}
					</ListRow>
				</li>
			{/each}
		</ul>
	</section>
</Card>

<Card>
	<section>
		<h2 id="{uid}-unused" tabindex="-1" bind:this={invitesHeading}>Unused invite links</h2>
		{#if data.invites.length > 0}
			<ul aria-labelledby="{uid}-unused">
				{#each data.invites as invite (invite.id)}
					<li>
						<ListRow
							title="Made {timeOf(invite.createdAt, data.now)}"
							detail="Expires {timeOf(invite.expiresAt, data.now)}"
						>
							{#snippet end()}
								<form method="POST" action="?/cancel" {@attach cancelLink()}>
									<input type="hidden" name="id" value={invite.id} />
									<Button
										type="submit"
										variant="outlined"
										aria-label="Cancel the link made {timeOf(invite.createdAt, data.now)}"
									>
										Cancel
									</Button>
								</form>
							{/snippet}
						</ListRow>
					</li>
				{/each}
			</ul>
		{:else}
			<p>There are no unused links.</p>
		{/if}
	</section>
</Card>

<Message {message} ondismiss={() => (message = null)} />

<style>
	section,
	:global(.invite) {
		display: flex;
		flex-direction: column;
		gap: var(--gap-cards);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li:not(:last-child) {
		border-bottom: 1px solid var(--color-line);
	}

	form {
		display: grid;
	}

	p {
		margin: 0;
		color: var(--color-quiet);
	}
</style>
