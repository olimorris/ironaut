import { LOGGED_BY_HEADER } from '../../offline/format.ts';
import { errorReply } from '../equipment/requests.ts';

/** The only 409 that the routes for sets give, so a device can act on the status alone. */
export const sendSessionFirst = () =>
	errorReply(409, "This set's session isn't stored. Send the session, then the set again.");

/**
 * The answer to a request that names another account as the one that logged what it sends. Someone else
 * can sign in on a device just before it sends. Undefined if the request names this person, or nobody.
 */
export function refuseIfLoggedByAnother(request: Request, userId: number): Response | undefined {
	const loggedBy = request.headers.get(LOGGED_BY_HEADER);
	if (loggedBy === null || loggedBy === String(userId)) return undefined;
	return errorReply(403, 'Another account logged this. Sign in to it, then send this again.');
}
