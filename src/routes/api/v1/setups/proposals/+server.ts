import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { signInFirst } from '#lib/server/equipment/requests.ts';
import { readNewProposal } from '#lib/server/setups/http.ts';
import { listProposals, proposeSetup } from '#lib/server/setups/index.ts';
import type { RequestHandler } from './$types';

// Approving, rejecting and restoring must never be routes here. See the ADR on setup revisions.

export const GET: RequestHandler = ({ locals }) => {
	if (!locals.user) return signInFirst();
	return json({ proposals: listProposals(getDb(), locals.user.id) });
};

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return signInFirst();
	const read = await readNewProposal(request);
	if ('refusal' in read) return read.refusal;

	const result = proposeSetup(getDb(), locals.user.id, read.proposal);
	if ('outOfDate' in result) {
		const current = result.outOfDate;
		const message = `The setup has changed. Propose against revision ${current.revision}.`;
		return json({ message, current }, { status: 409 });
	}
	if ('errors' in result) {
		return json({ message: 'The setup is invalid.', errors: result.errors }, { status: 422 });
	}
	return json(result.proposal, { status: 201 });
};
