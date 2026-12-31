<!-- Says what was just changed, with a way to undo it, or why it couldn't be. -->
<script lang="ts">
	import Message, { type Shown } from './Message.svelte';

	interface Props {
		/** The last change made. It's offered an undo only if it has one. */
		change?: { text: string; undo?: () => unknown } | null;
		/** Why something couldn't be done, as a whole sentence. It's shown in place of the change. */
		problem?: string | null;
		/** Undo can't work without a connection, so it isn't offered. */
		offline?: boolean;
		ondismiss: () => void;
	}

	let { change = null, problem = null, offline = false, ondismiss }: Props = $props();

	let message = $derived.by((): Shown | null => {
		if (!change) return problem === null ? null : { text: problem, problem: true };
		let text = problem ?? change.text;
		let { undo } = change;
		if (offline && undo) {
			const sentence = problem ?? `${change.text}.`;
			text = `${sentence} Undo needs a connection.`;
			undo = undefined;
		}
		return { text, undo, problem: problem !== null };
	});
</script>

<Message {message} {ondismiss} />
