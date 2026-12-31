import { fail, redirect, type Cookies } from '@sveltejs/kit';
import { exercises as builtInExercises } from '#lib/exercises/index.ts';
import { getDb } from '#lib/server/db/index.ts';
import { approveProposal, rejectProposal, restoreRevision } from '#lib/server/setups/decide.ts';
import { parseWholeNumber } from '#lib/server/setups/http.ts';
import {
	currentRevision,
	describeChanges,
	listProposals,
	listRevisions,
	readProposal,
	readRevision,
	userExerciseNames
} from '#lib/server/setups/index.ts';
import { describeDays } from './describe-setup.ts';
import type { Actions, PageServerLoad } from './$types';

// The hook in `src/hooks.server.ts` sends anyone who isn't signed in away, so there's a user here.

export const load: PageServerLoad = ({ locals }) => {
	const db = getDb();
	const userId = locals.user!.id;
	const current = currentRevision(db, userId);
	// `userExerciseNames` has only the person's own exercises, and the built-in ones need names too.
	const exerciseNames = new Map([
		...builtInExercises.map(({ id, name }) => [id, name] as const),
		...userExerciseNames(db, userId)
	]);
	const setupOf = (revision: number) => readRevision(db, userId, revision)!.setup;

	const waitingProposals = listProposals(db, userId)
		.filter(({ status }) => status === 'waiting')
		.map(({ id, createdAt, baseRevision }) => {
			const { setup } = readProposal(db, userId, id)!;
			return {
				id,
				createdAt,
				isOutOfDate: baseRevision !== current.revision,
				changes: describeChanges(setupOf(baseRevision), setup, exerciseNames)
			};
		});

	const earlierRevisions = listRevisions(db, userId)
		.filter(({ revision }) => revision !== current.revision)
		.map(({ revision, createdAt }) => {
			const setup = setupOf(revision);
			// The first revision has nothing before it to compare with.
			const changes =
				revision === 1 ? null : describeChanges(setupOf(revision - 1), setup, exerciseNames);
			return { revision, createdAt, name: setup.name, changes };
		});

	return {
		setup: {
			name: current.setup.name,
			minRestDays: current.setup.programme.minRestDays,
			rotation: current.setup.programme.rotation.map(
				(dayKey) => current.setup.programme.days[dayKey].name
			),
			days: describeDays(current.setup, exerciseNames)
		},
		waitingProposals,
		earlierRevisions
	};
};

/** Reads the number in a form's field, along with the cookies that say who sent it. */
async function readDecision(
	{ request, cookies }: { request: Request; cookies: Cookies },
	field: 'proposalId' | 'revision'
) {
	const form = await request.formData();
	return { cookies, number: parseWholeNumber(String(form.get(field))) };
}

const noSuchProposal = () => fail(404, { problem: "That proposed change doesn't exist." });
const noSuchRevision = () => fail(404, { problem: "That earlier setup doesn't exist." });

function alreadyDecided(decision: 'approved' | 'rejected') {
	const word = decision === 'approved' ? 'accepted' : 'rejected';
	return fail(409, { problem: `That change was already ${word}.` });
}

export const actions: Actions = {
	async accept(event) {
		const { cookies, number } = await readDecision(event, 'proposalId');
		if (number === undefined) return noSuchProposal();

		const result = approveProposal(getDb(), cookies, number);
		if ('notSignedIn' in result) redirect(303, '/sign-in');
		if ('notFound' in result) return noSuchProposal();
		if ('alreadyDecided' in result) return alreadyDecided(result.alreadyDecided);
		if ('outOfDate' in result) {
			const problem =
				'Your setup has changed since this was proposed, so nothing was changed. You can reject it.';
			return fail(409, { problem });
		}
		return { done: 'Accepted. Your setup is updated.' };
	},

	async reject(event) {
		const { cookies, number } = await readDecision(event, 'proposalId');
		if (number === undefined) return noSuchProposal();

		const result = rejectProposal(getDb(), cookies, number);
		if ('notSignedIn' in result) redirect(303, '/sign-in');
		if ('notFound' in result) return noSuchProposal();
		if ('alreadyDecided' in result) return alreadyDecided(result.alreadyDecided);
		return { done: 'Rejected. Your setup is unchanged.' };
	},

	async restore(event) {
		const { cookies, number } = await readDecision(event, 'revision');
		if (number === undefined) return noSuchRevision();

		const result = restoreRevision(getDb(), cookies, number);
		if ('notSignedIn' in result) redirect(303, '/sign-in');
		if ('notFound' in result) return noSuchRevision();
		if ('alreadyCurrent' in result) return { done: "That's already your setup." };
		return { done: 'Restored. The setup you had before is under Earlier versions.' };
	}
};
