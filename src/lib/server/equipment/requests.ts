import { error, json, type RequestEvent } from '@sveltejs/kit';
import type { InputProblem } from '../../equipment/index.ts';

// How `/api/v1/` routes answer. See the ADR on the API.

/** The hook has already turned away anyone signed out. This makes a route safe without it, too. */
export function signedInUserId({ locals }: Pick<RequestEvent, 'locals'>): number {
	if (!locals.user) error(401, 'Sign in first');
	return locals.user.id;
}

/** The request's JSON. Another content type is refused, so another site's form can't send it. */
export async function readJson(request: Request): Promise<unknown> {
	const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
	if (type !== 'application/json') error(415, 'Send the body as application/json.');
	// An unreadable body comes back as undefined, which no schema accepts.
	return request.json().catch(() => undefined);
}

export const badInput = ({ field, message }: InputProblem) =>
	json({ message, field }, { status: 400 });
