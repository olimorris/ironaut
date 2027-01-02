import { fail, redirect, type Cookies } from '@sveltejs/kit';
import { exercises as builtInExercises } from '#lib/exercises/index.ts';
import { getDb } from '#lib/server/db/index.ts';
import { toCurrentFormat } from '#lib/server/setups/current-format.ts';
import { approveProposal, rejectProposal, restoreRevision } from '#lib/server/setups/decide.ts';
import { parseWholeNumber, readSetupFileUpload } from '#lib/server/setups/http.ts';
import { importSetup, type ImportRefusal } from '#lib/server/setups/import.ts';
import {
	currentRevision,
	describeIfReadable,
	listProposals,
	listRevisions,
	readProposal,
	readRevision,
	userExerciseNames
} from '#lib/server/setups/index.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import type { Setup } from '#lib/setup/index.ts';
import { diffSetupFiles, findShortChange } from './change-review.ts';
import { describeDays } from './describe-setup.ts';
import { previewProposal } from './preview.ts';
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
	const currentSetup = toCurrentFormat(db, userId, current.setup);
	const setupOf = (revision: number) =>
		toCurrentFormat(db, userId, readRevision(db, userId, revision)!.setup);

	const waitingProposals = listProposals(db, userId)
		.filter(({ status }) => status === 'waiting')
		.map(({ id, createdAt, isOutOfDate }) => {
			const proposal = readProposal(db, userId, id)!;
			const { changes, exercisesToAdd } = proposal;
			const pendingIds = exercisesToAdd.map((exercise) => exercise.id);
			const setup = toCurrentFormat(db, userId, proposal.setup, pendingIds);
			// One that's out of date was made against an earlier setup than the current one.
			const both =
				!isOutOfDate && currentSetup.ok && setup.ok
					? ([currentSetup.setup, setup.setup] as const)
					: null;
			return {
				id,
				createdAt,
				isOutOfDate,
				changes,
				exercisesToAdd,
				// An exercise to add is a second change, which a short heading would leave out.
				shortChange:
					both && exercisesToAdd.length === 0 ? findShortChange(...both, exerciseNames) : null,
				fileLines: both ? diffSetupFiles(...both) : null,
				// One that's out of date can't be accepted, and its base is no longer the current setup.
				preview: isOutOfDate ? null : previewProposal(db, userId, id, currentSetup, setup)
			};
		});

	// Newest first, so each one's predecessor follows it. Numbers don't always start at 1.
	const revisions = listRevisions(db, userId);
	const earlierRevisions = revisions
		.map(({ revision, createdAt }, index) => ({
			revision,
			createdAt,
			previous: revisions[index + 1]?.revision
		}))
		.filter(({ revision }) => revision !== current.revision)
		.map(({ revision, createdAt, previous }) => {
			const setup = setupOf(revision);
			// The earliest revision has nothing before it to compare with.
			const changes =
				previous === undefined ? null : describeIfReadable(setupOf(previous), setup, exerciseNames);
			return { revision, createdAt, name: setup.ok ? setup.setup.name : null, changes };
		});

	return {
		/** Null if it's in an older format that can't be migrated. */
		setup: currentSetup.ok ? describeSetup(currentSetup.setup, exerciseNames) : null,
		waitingProposals,
		earlierRevisions,
		unit: weightUnit(db, userId)
	};
};

function describeSetup(setup: Setup, exerciseNames: ReadonlyMap<string, string>) {
	const { minRestDays, rotation, days } = setup.programme;
	return {
		name: setup.name,
		minRestDays,
		rotation: rotation.map((dayKey) => days[dayKey].name),
		days: describeDays(setup, exerciseNames)
	};
}

/** Reads the number in a form's field, along with the cookies that say who sent it. */
async function readDecision(
	{ request, cookies }: { request: Request; cookies: Cookies },
	field: 'proposalId' | 'revision'
) {
	const form = await request.formData();
	return { cookies, number: parseWholeNumber(String(form.get(field))) };
}

const importRefused = ({ reason, message, errors }: ImportRefusal) =>
	fail(reason === 'tooLarge' ? 413 : 400, { problem: message, importErrors: errors });

const noSuchProposal = () => fail(404, { problem: "That proposed change doesn't exist." });
const noSuchRevision = () => fail(404, { problem: "That earlier setup doesn't exist." });

function alreadyDecided(decision: 'approved' | 'rejected') {
	const word = decision === 'approved' ? 'accepted' : 'rejected';
	return fail(409, { problem: `That change was already ${word}.` });
}

export const actions: Actions = {
	async import({ request, locals }) {
		const upload = await readSetupFileUpload(request);
		if ('refusal' in upload) return importRefused(upload.refusal);

		const result = importSetup(getDb(), locals.user!.id, upload.file);
		if ('refusal' in result) return importRefused(result.refusal);
		// The page shows each waiting proposal's summary, so this scrolls to the new one.
		redirect(303, `/setups#proposal-${result.proposal.id}`);
	},

	async accept(event) {
		const { cookies, number } = await readDecision(event, 'proposalId');
		if (number === undefined) return noSuchProposal();

		const result = approveProposal(getDb(), cookies, number);
		if ('notSignedIn' in result) redirect(303, '/sign-in');
		if ('notFound' in result) return noSuchProposal();
		if ('alreadyDecided' in result) return alreadyDecided(result.alreadyDecided);
		if ('outOfDate' in result) {
			const problem =
				"Your setup or Ironaut's setup format has changed since this was proposed, so nothing was changed. You can reject it.";
			return fail(409, { problem });
		}
		return {
			done: 'Accepted. Your setup is updated.',
			// What to restore to undo this. Each change adds one revision.
			undoRevision: result.current.revision - 1
		};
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
		if ('errors' in result) {
			const problem =
				"That setup couldn't be restored, because this version of Ironaut can't read its format. Your setup is unchanged.";
			return fail(409, { problem });
		}
		return { done: 'Restored. The setup you had before is under Earlier versions.' };
	}
};
