import { errorReply } from '../equipment/requests.ts';

/** The only 409 that the routes for sets give, so a device can act on the status alone. */
export const sendSessionFirst = () =>
	errorReply(409, "This set's session isn't stored. Send the session, then the set again.");
