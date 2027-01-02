<!-- The form that makes a key: its name, what it can do, and proof of who's asking. -->
<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { enhance } from '$app/forms';
	import Card from '#lib/ui/Card.svelte';
	import Button from '#lib/ui/Button.svelte';
	import PermissionChoice from '#lib/ui/PermissionChoice.svelte';
	import TextField from '#lib/ui/TextField.svelte';
	import CodeField from '../../../(auth)/CodeField.svelte';
	import Screen from '../Screen.svelte';

	interface Props {
		accessLevels: ComponentProps<typeof PermissionChoice>['permissions'];
		maxNameLength: number;
		/** Whether to ask for a code. */
		twoFactor: boolean;
		/** What came back, when the key wasn't made. */
		refused?: {
			name: string;
			scope: string;
			problems: { name?: string; password?: string; code?: string };
		};
	}

	let { accessLevels, maxNameLength, twoFactor, refused }: Props = $props();

	// A second press would make a second key, and only the last is shown.
	let isSending = $state(false);

	const sendOnce = enhance(({ formElement }) => {
		isSending = true;
		return async ({ update }) => {
			await update();
			isSending = false;
			// Screen readers then read the error each time, even when it's the same as the last one.
			formElement.querySelector<HTMLElement>('[aria-invalid]')?.focus();
		};
	});
</script>

<Screen title="Make a key" back={{ href: '/settings/connections', label: 'Back to connections' }}>
	<Card>
		<section>
			<p class="quiet">
				For Claude Code, Codex, or any other tool that can send a key. It works until you revoke it
				or set a new password.
			</p>
			<p class="quiet">What a tool reads is sent to the company that runs its AI.</p>
		</section>
	</Card>
	<Card>
		<form method="POST" {@attach sendOnce}>
			<TextField
				variant="form"
				label="Name"
				hint="So you can tell it apart later"
				name="name"
				value={refused?.name}
				maxlength={maxNameLength}
				autocomplete="off"
				error={refused?.problems.name}
				required
			/>
			<PermissionChoice
				legend="What it can do"
				permissions={accessLevels}
				selected={refused?.scope}
			/>
			<TextField
				variant="form"
				label="Your password"
				name="password"
				type="password"
				autocomplete="current-password"
				error={refused?.problems.password}
				required
			/>
			{#if twoFactor}
				<CodeField error={refused?.problems.code} />
			{/if}
			<Button type="submit" size="large" disabled={isSending}>Make key</Button>
		</form>
	</Card>
</Screen>

<style>
	form {
		display: grid;
		gap: var(--gap-sections);
	}
</style>
