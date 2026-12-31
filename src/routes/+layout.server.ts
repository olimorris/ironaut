import { getDb } from '#lib/server/db/index.ts';
import { listProposals } from '#lib/server/setups/index.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals, url }) => {
	// Reading the path makes this run again on every page change, so that a proposal that has just
	// arrived gets marked in the navigation.
	void url.pathname;

	// Nobody is signed in on the setup and sign-in pages.
	if (!locals.user) return { hasWaitingProposal: false };

	const proposals = listProposals(getDb(), locals.user.id);
	return { hasWaitingProposal: proposals.some(({ status }) => status === 'waiting') };
};
