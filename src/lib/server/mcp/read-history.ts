import { z } from 'zod';
import type { HistoryFilter, SessionWithSets } from '../../history/index.ts';
import { UNPLANNED_WORKOUT_DAY } from '../../workout/rotation.ts';
import type { Db } from '../db/index.ts';
import { equipmentNames } from '../equipment/index.ts';
import { readHistory as readStoredHistory } from '../history/index.ts';
import { READ } from '../oauth/scopes.ts';
import { userExerciseNames } from '../setups/index.ts';
import { defineTool, READS_ONLY, refusedFields } from './define-tool.ts';

/** Apps limit how long a reply can be. A page can go over this only if one session does alone. */
const MAX_SETS_PER_PAGE = 100;
/** For sessions with few sets or none. */
const MAX_SESSIONS_PER_PAGE = 50;

/** The start time and ID of the last session on a page. */
const PAGE_TOKEN = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z_[0-9a-f-]{36}$/;

const date = z.iso.date({ error: 'Use a real date written as YYYY-MM-DD' });

const input = z
	.strictObject({
		from: date
			.optional()
			.describe('The first day, as YYYY-MM-DD. Give `to` as well, and leave out `exercise`.'),
		to: date.optional().describe('The last day, as YYYY-MM-DD. It is included.'),
		exercise: z
			.string()
			.min(1)
			.optional()
			.describe(
				'An exercise ID from search_exercises or a setup, for every time it was done. Leave out `from` and `to`.'
			),
		pageToken: z
			.string()
			.regex(PAGE_TOKEN, 'Use the nextPageToken from the last reply, exactly as it was')
			.optional()
			.describe(
				'Leave this out at first. To fetch more, repeat the call with the nextPageToken from the last reply.'
			)
	})
	.refine(
		({ from, to, exercise }) =>
			exercise === undefined
				? from !== undefined && to !== undefined
				: from === undefined && to === undefined,
		'Give both `from` and `to`, or only `exercise`'
	)
	.refine(({ from, to }) => !from || !to || from <= to, '`from` has to be on or before `to`');

const setOutput = z.object({
	exercise: z.string().describe('The exercise ID'),
	exerciseName: z.string().describe('"unknown" if the exercise no longer exists'),
	equipment: z.string().describe("The ID of the piece of this person's equipment that was used"),
	equipmentName: z.string().describe('"unknown" if the equipment no longer exists'),
	position: z
		.number()
		.describe("The exercise's place in the workout, from 1. All its sets there share it."),
	weightKg: z
		.number()
		.describe(
			'The weight in kg, whichever unit the person sees in Ironaut. For a barbell it includes the bar, for dumbbells it is one dumbbell, and for bodyweight it is the weight added, so 0 means none.'
		),
	fullReps: z.number().describe('Full reps. Only these count towards progress.'),
	partialReps: z.number().describe('Partial reps, which are not in fullReps'),
	restPauseReps: z
		.number()
		.describe('Reps done after a short pause within the set, which are not in fullReps'),
	isWarmup: z.boolean().describe('True for a warm-up set, false for a working set'),
	reachedFailure: z.boolean().describe('True if the set was taken to failure'),
	setupRevision: z.number().describe('The revision of the setup they were following'),
	completedAt: z.string().describe('When the set was done, in UTC')
});

const output = z.object({
	sessions: z
		.array(
			z.object({
				id: z.string(),
				date: z.string().describe('The day of the workout where the person was, as YYYY-MM-DD'),
				startedAt: z.string().describe('When it started, in UTC'),
				setupDay: z
					.string()
					.describe(
						'The key of the training day they did, such as "push". ' +
							`"${UNPLANNED_WORKOUT_DAY}" means they started with no exercises and added them as they went, so it was not a day in the setup. ` +
							'A workout imported from another app can have a name here instead, which is not a day in the setup.'
					),
				sets: z
					.array(setOutput)
					.describe('In the order they were done. For an exercise, only the sets of that exercise.')
			})
		)
		.describe('Workouts, newest first'),
	hasMore: z
		.boolean()
		.describe('True if there are older sessions to fetch. Say so if you answer without them.'),
	nextPageToken: z
		.string()
		.optional()
		.describe('Send this as pageToken to fetch the next sessions. Only given if hasMore is true.')
});

export const readHistory = defineTool({
	name: 'read_history',
	title: 'Read workout history',
	description:
		'Returns the workouts this person logged, with every set. Give `from` and `to` for a range of ' +
		'dates, or `exercise` for every time they did one exercise. All weights are in kg. The newest ' +
		"workouts come first. A long history comes in pages: when hasMore is true, there's more to " +
		'fetch, so call again with nextPageToken before you draw conclusions about the whole period. ' +
		'An empty list means that nothing was logged. An exercise ID that does not exist gets an ' +
		'error instead. For what they plan to do, use get_setup.',
	requiredScopes: [READ],
	annotations: READS_ONLY,
	input,
	output,
	run(db, userId, { pageToken, ...filter }) {
		// The input's checks leave either both dates or an exercise.
		const newestFirst = readStoredHistory(db, userId, filter as HistoryFilter).toReversed();
		// History can hold IDs that aren't in the list of exercises, so it is looked at first.
		if (filter.exercise !== undefined && newestFirst.length === 0) {
			refuseUnknownExercise(db, userId, filter.exercise);
		}
		const remaining = pageToken
			? newestFirst.filter((session) => isAfterPage(session, pageToken))
			: newestFirst;

		const page = firstPage(remaining);
		const sessions = withNames(db, userId, page);
		if (page.length === remaining.length) return { sessions, hasMore: false };
		return { sessions, hasMore: true, nextPageToken: pageTokenFor(page.at(-1)!) };
	}
});

/** Otherwise a misspelled ID would look like an exercise the person has never done. */
function refuseUnknownExercise(db: Db, userId: number, exercise: string) {
	if (userExerciseNames(db, userId).has(exercise)) return;
	const message =
		`There is no exercise with the ID ${JSON.stringify(exercise)}. ` +
		'Find its ID with search_exercises';
	throw refusedFields([{ path: 'exercise', message }]);
}

/** Whole sessions only, and always at least one if there are any. */
function firstPage(sessions: SessionWithSets[]): SessionWithSets[] {
	const page: SessionWithSets[] = [];
	let setCount = 0;
	for (const session of sessions) {
		setCount += session.sets.length;
		const isFull = page.length === MAX_SESSIONS_PER_PAGE || setCount > MAX_SETS_PER_PAGE;
		if (isFull && page.length > 0) break;
		page.push(session);
	}
	return page;
}

const pageTokenFor = ({ startedAt, id }: SessionWithSets) => `${startedAt}_${id}`;

/**
 * Compares positions instead of looking for the session, which may have lost its sets since. Times
 * and IDs are each written in one form only, so comparing them as text gives history's own order.
 */
const isAfterPage = (session: SessionWithSets, pageToken: string) =>
	pageTokenFor(session) < pageToken;

function withNames(db: Db, userId: number, sessions: SessionWithSets[]) {
	const exerciseNames = userExerciseNames(db, userId);
	const pieceNames = equipmentNames(db, userId);
	return sessions.map(({ id, date, startedAt, setupDay, sets }) => ({
		id,
		date,
		startedAt,
		setupDay,
		sets: sets.map((set) => ({
			exercise: set.exercise,
			exerciseName: exerciseNames.get(set.exercise) ?? 'unknown',
			equipment: set.equipment,
			equipmentName: pieceNames.get(set.equipment) ?? 'unknown',
			position: set.position,
			weightKg: set.weightKg,
			fullReps: set.fullReps,
			partialReps: set.partialReps,
			restPauseReps: set.restPauseReps,
			isWarmup: set.isWarmup,
			reachedFailure: set.reachedFailure,
			setupRevision: set.setupRevision,
			completedAt: set.completedAt
		}))
	}));
}
