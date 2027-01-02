<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Card from '#lib/ui/Card.svelte';
	import ListRow from '#lib/ui/ListRow.svelte';
	import PermissionChoice from '#lib/ui/PermissionChoice.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import WarningBox from '#lib/ui/WarningBox.svelte';
	import Wordmark from '#lib/ui/Wordmark.svelte';
	import CodeField from '../../(auth)/CodeField.svelte';
	import Screen from '../../settings/connections/Screen.svelte';

	/** `form` is what came back when the password or code was wrong. */
	let { data, form } = $props();

	let proof: HTMLFormElement;

	// A second press would make a second connection.
	let sent = $state(false);
	const onsubmit = () => {
		sent = true;
	};

	// The page has loaded again from the top, so what's wrong may be out of view.
	$effect(() => {
		if (form)
			proof.querySelector('.field:has([aria-invalid])')?.scrollIntoView({ block: 'nearest' });
	});
</script>

<!-- Coming back with the browser's Back button can show this page as it was left. -->
<svelte:window onpageshow={() => (sent = false)} />

<svelte:head>
	<title>Let {data.appName} use Ironaut? - Ironaut</title>
</svelte:head>

<Screen>
	<Card>
		<header>
			<Wordmark />
			<h1 class="type-screen-title">Let {data.appName} use Ironaut?</h1>
			<p>
				{data.appName} is asking to use your account. What it reads is sent to the company that runs its
				AI.
			</p>
		</header>
	</Card>

	<Card>
		<PermissionChoice
			legend="What it can do"
			permissions={data.accessLevels}
			selected={form?.scope}
			form="allow"
		/>
	</Card>

	<Card as="ul" rows>
		<li><ListRow title={data.username} detail="The account you're signed in to" /></li>
		<li><ListRow title={data.returnsTo} detail="Where you go next, whichever you choose" /></li>
	</Card>

	<Card>
		<div class="last">
			{#if data.isGemini}
				<!-- Anyone with a Google account can start this, and Ironaut can't tell whose it was. -->
				<WarningBox title="Only allow this if you've just added Ironaut in your own Gemini">
					If someone sent you the link, press Refuse. If you allowed it, their Gemini could use your
					account. You can disconnect it at any time in Settings.
				</WarningBox>
			{:else}
				<p class="quiet">
					Only allow this if you started it yourself, in {data.appName}. You can disconnect it at
					any time in Settings.
				</p>
			{/if}

			<!-- The Allow button at the foot sends this. -->
			<form
				id="allow"
				class="proof"
				method="POST"
				action="?/allow&{data.query}"
				bind:this={proof}
				{onsubmit}
			>
				<TextField
					variant="form"
					label="Your password"
					name="password"
					type="password"
					autocomplete="current-password"
					error={form?.problems.password}
					required
				/>
				{#if data.twoFactor}
					<CodeField error={form?.problems.code} />
				{/if}
			</form>
		</div>
	</Card>

	{#snippet foot()}
		<!-- Not sent by script, because the answer leads to another site. -->
		<form method="POST" action="?/refuse&{data.query}" {onsubmit}>
			<Button type="submit" variant="outlined" size="large" disabled={sent}>Refuse</Button>
		</form>
		<div>
			<Button type="submit" size="large" form="allow" disabled={sent}>Allow</Button>
		</div>
	{/snippet}
</Screen>

<style>
	header {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	h1 {
		overflow-wrap: anywhere;
	}

	/* The buttons at the foot fill their half. */
	form,
	div {
		display: grid;
	}

	.last,
	.proof {
		gap: var(--gap-sections);
	}
</style>
