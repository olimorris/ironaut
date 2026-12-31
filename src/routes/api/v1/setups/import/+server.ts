import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { signInFirst } from '#lib/server/equipment/requests.ts';
import { readSetupFileBody, refusedImport } from '#lib/server/setups/http.ts';
import { importSetup } from '#lib/server/setups/import.ts';
import type { RequestHandler } from './$types';

// The body is an exported setup file. This only makes a proposal: approving it must never be a
// route here. See the ADR on setup revisions.

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return signInFirst();
	const body = await readSetupFileBody(request);
	if ('refusal' in body) return body.refusal;

	const result = importSetup(getDb(), locals.user.id, body.file);
	if ('refusal' in result) return refusedImport(result.refusal);
	return json(result.proposal, { status: 201 });
};
