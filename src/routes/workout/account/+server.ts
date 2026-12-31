import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/** Who's signed in, so that a device only sends a person's sets while they are. */
export const GET: RequestHandler = ({ locals }) => json({ accountId: locals.user!.id });
