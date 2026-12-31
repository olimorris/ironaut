/** Telling "the server can't be reached" apart from an error of Ironaut's own. */
import { ACCOUNT_HEADER } from './format.ts';

/** What a proxy answers when it can't reach the server. The 52x and 530 are Cloudflare's. */
const GATEWAY_STATUSES = [502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 527, 530];

/** Whether something in between answered, because it couldn't reach Ironaut. */
export const isFromGateway = ({ status, headers }: Response) =>
	GATEWAY_STATUSES.includes(status) && !headers.has(ACCOUNT_HEADER);

/** The service worker's answer when a page asks for its data. SvelteKit makes it `page.error`. */
export const unreachableData = () =>
	Response.json({ message: "Ironaut can't be reached", offline: true }, { status: 503 });
