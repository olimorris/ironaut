import { json } from '@sveltejs/kit';
import type { FieldError } from './input.ts';

/** The reply to bad input. `errors` names each field to fix. */
export function badInput(errors: FieldError[]) {
	const message = errors
		.map(({ path, message }) => (path ? `${path}: ${message}` : message))
		.join('. ');
	return json({ message, errors }, { status: 400 });
}

/** The request's JSON body, or the reply to send if it isn't JSON. */
export async function readJson(request: Request): Promise<{ body: unknown } | { reply: Response }> {
	try {
		return { body: await request.json() };
	} catch {
		return { reply: badInput([{ path: '', message: 'Send a JSON object' }]) };
	}
}
