import { isDeepStrictEqual } from 'node:util';
import type { Db } from '#lib/server/db/index.ts';
import { replayProposal } from '#lib/server/preview/index.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import type { Setup, SetupValidation } from '#lib/setup/index.ts';

/** What a proposal would do, for the parts it changes. A part it leaves alone is null. */
export interface ProposalPreview {
	/** The replay of a change to the rules. */
	replay: { summary: string; sentences: string[] } | 'failed' | null;
	screen: { current: ScreenSetup; proposed: ScreenSetup } | null;
}

/** The parts of a setup that decide what its workout screen looks like. */
export interface ScreenSetup {
	workout: Setup['screens']['workout'];
	/** The `voice` message to show as the cue. */
	cueMessage: string | undefined;
}

export function previewProposal(
	db: Db,
	userId: number,
	proposalId: number,
	current: SetupValidation,
	proposed: SetupValidation,
	exerciseNames: ReadonlyMap<string, string>
): ProposalPreview {
	// Without both setups there's no telling what changed, so say the preview failed.
	if (!current.ok || !proposed.ok) return { replay: 'failed', screen: null };

	const rulesChanged = !isDeepStrictEqual(rulesOf(current.setup), rulesOf(proposed.setup));
	const screenChanged = !isDeepStrictEqual(
		current.setup.screens.workout,
		proposed.setup.screens.workout
	);
	return {
		replay: rulesChanged ? replaySentences(db, userId, proposalId, exerciseNames) : null,
		screen: screenChanged
			? { current: screenOf(current.setup), proposed: screenOf(proposed.setup) }
			: null
	};
}

/** What targets are worked out from. Names of days and their order don't change any. */
function rulesOf({ programme, progression }: Setup) {
	const exercisesByDay = Object.entries(programme.days).map(
		([key, day]) => [key, day.exercises] as const
	);
	return { exercisesByDay: Object.fromEntries(exercisesByDay), progression };
}

const screenOf = ({ screens, voice }: Setup): ScreenSetup => ({
	workout: screens.workout,
	cueMessage: voice.beforeSet
});

/** A failure is logged and reported, so that the proposal can still be decided. */
function replaySentences(
	db: Db,
	userId: number,
	proposalId: number,
	exerciseNames: ReadonlyMap<string, string>
): ProposalPreview['replay'] {
	try {
		const replay = replayProposal(db, userId, proposalId, weightUnit(db, userId));
		if (!replay || replay.outcome === 'setupUnreadable') return 'failed';

		const items = [...replay.differences, ...replay.newExercises, ...replay.notCompared];
		return {
			summary: replay.summary,
			// The replay only knows the person's own exercises, so a built-in one is named by its ID.
			// Each sentence starts with that name.
			sentences: items.map(({ exercise, exerciseName, sentence }) => {
				const name = exerciseNames.get(exercise) ?? exerciseName;
				return name + sentence.slice(exerciseName.length);
			})
		};
	} catch (error) {
		console.error(`Couldn't replay proposal ${proposalId}`, error);
		return 'failed';
	}
}
