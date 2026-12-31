import { json } from '@sveltejs/kit';
import type { InputProblem } from '../../equipment/index.ts';

// How `/api/v1/` routes answer. See the ADR on the API.
// Routes return their errors. SvelteKit's `error()` would send HTML to a client that doesn't ask for JSON.

export const errorReply = (status: number, message: string) => json({ message }, { status });

/** The hook has already turned away anyone signed out. This makes a route safe without it, too. */
export const signInFirst = () => errorReply(401, 'Sign in first');

/** The request's JSON. Another content type is refused, so another site's form can't send it. */
export async function readJson(
	request: Request
): Promise<{ value: unknown } | { refusal: Response }> {
	const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
	if (type !== 'application/json') {
		return { refusal: errorReply(415, 'Send the body as application/json.') };
	}
	// An unreadable body comes back as undefined, which no schema accepts.
	return { value: await request.json().catch(() => undefined) };
}

export const badInput = ({ field, message }: InputProblem) =>
	json({ message, field }, { status: 400 });
