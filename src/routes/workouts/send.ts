import { deserialize } from '$app/forms';

export type Refusal = { problem: string; isOutOfDate?: boolean };

const NOT_SENT =
	"Ironaut couldn't be reached, so nothing was saved. Check your connection and try again.";

/** Sends to one of the page's actions. A problem is a whole sentence to show. */
export async function send<Reply extends Record<string, unknown>>(
	action: 'save' | 'restore',
	fields: Record<string, string>
): Promise<{ reply: Reply } | Refusal> {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.set(name, value);

	let result;
	try {
		const response = await fetch(`?/${action}`, {
			method: 'POST',
			body,
			headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
		});
		result = deserialize<Reply, Refusal>(await response.text());
	} catch {
		// Nothing answered, or something in between did, such as a proxy that can't reach the server.
		return { problem: NOT_SENT };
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
