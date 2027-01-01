import { isDeepStrictEqual } from 'node:util';
import type { Db } from '#lib/server/db/index.ts';
import { replayProposal } from '#lib/server/preview/index.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import type { ExerciseInDay, Setup, SetupValidation } from '#lib/setup/index.ts';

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
	proposed: SetupValidation
): ProposalPreview {
	// Without both setups there's no telling what changed, so say the preview failed.
	if (!current.ok || !proposed.ok) return { replay: 'failed', screen: null };

	const rulesChanged = !isDeepStrictEqual(rulesOf(current.setup), rulesOf(proposed.setup));
	const screenChanged = !isDeepStrictEqual(drawnParts(current.setup), drawnParts(proposed.setup));
	return {
		replay: rulesChanged ? replaySentences(db, userId, proposalId) : null,
		screen: screenChanged
			? { current: screenOf(current.setup), proposed: screenOf(proposed.setup) }
			: null
	};
}

/**
 * What targets are worked out from. The names and order of days don't change any, and neither do an
 * exercise's note, rest time or superset.
 */
function rulesOf({ programme, progression }: Setup) {
	const exercisesByDay = Object.entries(programme.days).map(
		([key, day]) => [key, day.exercises.map(targetPartsOf)] as const
	);
	return { exercisesByDay: Object.fromEntries(exercisesByDay), progression };
}

/** Blanks what can't change a target. A field added later counts until it's blanked here. */
const targetPartsOf = (exercise: ExerciseInDay) => ({
	...exercise,
	note: undefined,
	restSeconds: undefined,
	superset: undefined
});

const screenOf = ({ screens, voice }: Setup): ScreenSetup => ({
	workout: screens.workout,
	cueMessage: voice.beforeSet
});

/** What a person would see on the screen. The cue's message only shows if the screen has a cue. */
function drawnParts(setup: Setup) {
	const { workout, cueMessage } = screenOf(setup);
	const hasCue = workout.some(({ component }) => component === 'cue');
	return { workout, cueMessage: hasCue ? cueMessage : undefined };
}

/** A failure is logged and reported, so that the proposal can still be decided. */
function replaySentences(db: Db, userId: number, proposalId: number): ProposalPreview['replay'] {
	try {
		const replay = replayProposal(db, userId, proposalId, weightUnit(db, userId));
		if (!replay || replay.outcome === 'setupUnreadable') return 'failed';

		const items = [...replay.differences, ...replay.newExercises, ...replay.notCompared];
		return { summary: replay.summary, sentences: items.map(({ sentence }) => sentence) };
	} catch (error) {
		console.error(`Couldn't replay proposal ${proposalId}`, error);
		return 'failed';
	}
}
