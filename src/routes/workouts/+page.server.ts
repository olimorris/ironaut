import { fail, redirect } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { listEquipment } from '#lib/server/equipment/index.ts';
import { readPlates } from '#lib/server/equipment/plates.ts';
import { listUserExercises } from '#lib/server/exercises/index.ts';
import { readHistory } from '#lib/server/history/index.ts';
import { restoreRevision, saveEditedSetup } from '#lib/server/setups/decide.ts';
import { parseWholeNumber } from '#lib/server/setups/http.ts';
import { currentRevision, readRevision, readSetupToEdit } from '#lib/server/setups/index.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import type { Actions, PageServerLoad } from './$types';

// `locals.user` is set on every page that isn't public. See `src/hooks.server.ts`.

/** What Today is shown from, what the device works out targets from, and what can be edited. */
export const load: PageServerLoad = ({ locals }) => {
	const db = getDb();
	const userId = locals.user!.id;
	const readAt = new Date().toISOString();
	const { revision, setup } = currentRevision(db, userId);
	return {
		accountId: userId,
		readAt,
		received: { revision, setup },
		editing: readSetupToEdit(db, userId),
		weightUnit: weightUnit(db, userId),
		equipment: listEquipment(db, userId),
		platesKg: readPlates(db, userId),
		exercises: listUserExercises(db, userId),
		// All of it, because rules can count back through any number of sessions.
		history: readHistory(db, userId, { from: '0000-01-01', to: '9999-12-31' })
	};
};

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

export const actions: Actions = {
	async save({ request, cookies }) {
		const form = await request.formData();
		const setup = parseJson(String(form.get('setup')));
		const openedRevision = parseWholeNumber(String(form.get('openedRevision')));
		if (openedRevision === undefined) {
			return fail(400, { problem: 'Reload the page and try again.' });
		}

		const result = saveEditedSetup(getDb(), cookies, { setup, openedRevision });
		if ('notSignedIn' in result) redirect(303, '/sign-in');
		if ('outOfDate' in result) return fail(409, { problem: result.message, isOutOfDate: true });
		if ('errors' in result) {
			const problems = result.errors.map(({ path, message }) =>
				path ? `${path}: ${message}` : message
			);
			return fail(400, { problem: `Not saved. ${problems.join(' ')}` });
		}
		// What to restore to undo this. Each save adds one revision.
		return { undoRevision: result.current.revision - 1 };
	},

	// The page for a finished workout's offer asks for these two, instead of having a `load`, so that it
	// also opens without a connection.

	read({ locals }) {
		const userId = locals.user!.id;
		return { accountId: userId, editing: readSetupToEdit(getDb(), userId) };
	},

	/** The workout with this key as one revision had it, to tell whether a save was stored. */
	async find({ request, locals }) {
		const form = await request.formData();
		const revision = parseWholeNumber(String(form.get('revision')));
		const key = String(form.get('workoutKey'));
		const db = getDb();
		const userId = locals.user!.id;
		const days = revision && readRevision(db, userId, revision)?.setup.programme.days;
		return {
			day: days && Object.hasOwn(days, key) ? days[key] : null,
			latestRevision: currentRevision(db, userId).revision
		};
	},

	async restore({ request, cookies }) {
		const form = await request.formData();
		const revision = parseWholeNumber(String(form.get('revision')));
		const noSuchRevision = () => fail(404, { problem: "That earlier setup doesn't exist." });
		if (revision === undefined) return noSuchRevision();

		const result = restoreRevision(getDb(), cookies, revision);
		if ('notSignedIn' in result) redirect(303, '/sign-in');
		if ('notFound' in result) return noSuchRevision();
		if ('errors' in result) {
			const problem =
				"That setup couldn't be restored, because this version of Ironaut can't read its format.";
			return fail(409, { problem });
		}
		return { isRestored: true };
	}
};
