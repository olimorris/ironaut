import type { RequestHandler } from './$types';

/** Says the server is answering requests. */
export const GET: RequestHandler = () =>
	new Response('ok', { headers: { 'cache-control': 'no-store' } });
