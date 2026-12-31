import { ACCOUNT_HEADER } from './format.ts';

/**
 * The account that's signed in, or `NOBODY`. Undefined if Ironaut itself doesn't answer: a proxy or
 * a Wi-Fi sign-in page doesn't count.
 */
export async function askWho(): Promise<string | undefined> {
	try {
		const reply = await fetch('/health', {
			cache: 'no-store',
			signal: AbortSignal.timeout(10_000)
		});
		return (reply.ok && reply.headers.get(ACCOUNT_HEADER)) || undefined;
	} catch {
		return undefined;
	}
}
