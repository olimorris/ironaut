import { deserialize } from '$app/forms';
import { resolve } from '$app/paths';

export type Refusal = { problem: string; isOutOfDate?: boolean };

/** The server may have saved it before the connection dropped, so this can't say that it didn't. */
const NO_ANSWER =
	"Ironaut didn't answer, so your change may not have been saved. Check your connection and try again.";

/** A request that hangs would otherwise keep an editor from being used. */
const TIMEOUT_MS = 30_000;

/** Sends to one of the Workouts page's actions. A problem is a whole sentence to show. */
export async function send<Reply extends Record<string, unknown>>(
	action: 'save' | 'restore' | 'read' | 'find',
	fields: Record<string, string>
): Promise<{ reply: Reply } | Refusal> {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.set(name, value);

	let result;
	try {
		const response = await fetch(`${resolve('/workouts')}?/${action}`, {
			method: 'POST',
			body,
			signal: AbortSignal.timeout(TIMEOUT_MS),
			headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
		});
		result = deserialize<Reply, Refusal>(await response.text());
	} catch {
		// Nothing answered, or something in between did, such as a proxy that can't reach the server.
		return { problem: NO_ANSWER };
	}
	if (result.type === 'success') return { reply: result.data! };
	if (result.type === 'failure') return result.data!;
	if (result.type === 'redirect') {
		// Their sign-in has ended.
		location.assign(result.location);
		return { problem: 'Sign in again to save.' };
	}
	return { problem: 'Something went wrong on the server, so nothing was saved. Try again.' };
}
