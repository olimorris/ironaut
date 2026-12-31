import type { Equipment } from '../../equipment/index.ts';
import { weightsOf } from '../../equipment/index.ts';
import { toPastSessions, type SessionWithSets } from '../../history/index.ts';
import { nextTarget, type NextTarget, type PastSession } from '../../rules/index.ts';
import { isSameWeight } from '../../rules/available-weights.ts';
import type { ExerciseInDay, Setup } from '../../setup/index.ts';
import type { WeightUnit } from '../../voice/index.ts';
import { addedExerciseSentence, sentencesFor, summarise } from './sentences.ts';

const SESSIONS_TO_REPLAY = 10;

/** What one setup would have set. Its weight is in kg. */
export type PlannedTarget = NextTarget | { kind: 'notInSetup' };

/** An exercise as it was done in one of the replayed sessions. */
export interface SessionExercise {
	sessionId: string;
	/** The session's calendar date, as YYYY-MM-DD. */
	date: string;
	exercise: string;
	exerciseName: string;
	/** An equipment ID. */
	equipment: string;
	/** The exercise's place in the workout, from 1. */
	position: number;
}

export interface TargetDifference extends SessionExercise {
	active: PlannedTarget;
	proposed: PlannedTarget;
	sentence: string;
}

export interface NewExercise {
	exercise: string;
	exerciseName: string;
	/**
	 * The session where it was first done on that equipment. Null if the proposal adds the exercise
	 * and the person has never done it.
	 */
	firstDone: SessionExercise | null;
	sentence: string;
}

/** An exercise whose equipment was removed, so the weights it could be set to aren't known. */
export interface NotCompared extends SessionExercise {
	sentence: string;
}

/** How a replay turned out, when both setups could be read. */
export type ReplayedOutcome = 'targetsDiffer' | 'sameTargets' | 'nothingCompared' | 'noHistory';

export interface Replay {
	/** `nothingCompared` means there is history, but no target could be worked out from it. */
	outcome: ReplayedOutcome | 'setupUnreadable';
	/** The outcome as a sentence. */
	summary: string;
	/** How many sessions were replayed, 10 at most. */
	sessionCount: number;
	/** Oldest session first, like the lists below. */
	differences: TargetDifference[];
	newExercises: NewExercise[];
	notCompared: NotCompared[];
}

export interface ReplayInput {
	/** Both setups must be valid and in the current format. */
	active: Setup;
	proposed: Setup;
	/** All of the person's history, in any order. */
	sessions: readonly SessionWithSets[];
	/** Without the pieces they've removed. */
	equipment: readonly Equipment[];
	/** By ID, including removed pieces. */
	equipmentNames: ReadonlyMap<string, string>;
	/** By ID. */
	exerciseNames: ReadonlyMap<string, string>;
	unit: WeightUnit;
}

/** Works out each exercise's target under both setups, from the sessions before it. */
export function replaySetups(input: ReplayInput): Replay {
	const sessions = trainedSessions(input.sessions);
	const history = toPastSessions(sessions);
	const firstReplayed = Math.max(0, sessions.length - SESSIONS_TO_REPLAY);
	const replayed = sessions.slice(firstReplayed);

	const differences: TargetDifference[] = [];
	const newExercises: NewExercise[] = [];
	const notCompared: NotCompared[] = [];
	let comparedCount = 0;

	for (const [index, session] of replayed.entries()) {
		const earlierHistory = history.slice(0, firstReplayed + index);
		const sessionExercises = exercisesIn(session, input.exerciseNames);
		for (const done of sessionExercises) {
			const targets = targetsFor(done, session, earlierHistory, input);
			if (targets.active.kind === 'notInSetup' && targets.proposed.kind === 'notInSetup') {
				continue;
			}

			const sentences = sentencesFor(done, sessionExercises, input);
			const { exercise, exerciseName } = done;
			if (isNew(targets)) {
				newExercises.push({
					exercise,
					exerciseName,
					firstDone: done,
					sentence: sentences.firstTime()
				});
			} else if (!input.equipment.some(({ id }) => id === done.equipment)) {
				notCompared.push({ ...done, sentence: sentences.equipmentRemoved() });
			} else {
				comparedCount++;
				if (!isSameTarget(targets.active, targets.proposed)) {
					differences.push({ ...done, ...targets, sentence: sentences.difference(targets) });
				}
			}
		}
	}

	const outcome = outcomeOf({
		sessionCount: replayed.length,
		comparedCount,
		differenceCount: differences.length
	});
	return {
		outcome,
		summary: summarise(outcome, replayed.length, differences.length),
		sessionCount: replayed.length,
		differences,
		newExercises: [...newExercises, ...addedAndNeverDone(input, sessions)],
		notCompared
	};
}

/** Oldest first, without those that have no working sets, because they had no target to beat. */
function trainedSessions(sessions: readonly SessionWithSets[]): SessionWithSets[] {
	return sessions
		.filter(({ sets }) => sets.some((set) => !set.isWarmup))
		.toSorted((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
}

/** Each exercise that has working sets, in workout order, once per place and piece of equipment. */
function exercisesIn(
	session: SessionWithSets,
	exerciseNames: ReadonlyMap<string, string>
): SessionExercise[] {
	const found = new Map<string, SessionExercise>();
	for (const { exercise, equipment, position, isWarmup } of session.sets) {
		if (isWarmup) continue;
		found.set(JSON.stringify([position, exercise, equipment]), {
			sessionId: session.id,
			date: session.date,
			exercise,
			exerciseName: exerciseNames.get(exercise) ?? exercise,
			equipment,
			position
		});
	}
	return [...found.values()].sort((a, b) => a.position - b.position);
}

function targetsFor(
	done: SessionExercise,
	session: SessionWithSets,
	earlierHistory: readonly PastSession[],
	{ active, proposed, equipment }: ReplayInput
): { active: PlannedTarget; proposed: PlannedTarget } {
	const piece = equipment.find(({ id }) => id === done.equipment);
	const availableWeightsKg = piece ? weightsOf(piece) : [];

	const targetUnder = (setup: Setup): PlannedTarget => {
		const entry = findEntry(setup, done, session);
		if (!entry) return { kind: 'notInSetup' };
		return nextTarget({
			exercise: entry,
			rules: setup.progression[entry.progression],
			equipment: done.equipment,
			// Where it was really done, even if the proposal moves it, so both see the same declines.
			position: done.position,
			history: earlierHistory,
			availableWeightsKg
		});
	};
	return { active: targetUnder(active), proposed: targetUnder(proposed) };
}

/**
 * The setup's entry for an exercise from a session. It's looked for on the day that was trained,
 * then on the others, because a proposal can rename a day or move the exercise.
 */
function findEntry(
	{ programme: { days } }: Setup,
	{ exercise, position }: SessionExercise,
	{ setupDay, sets }: SessionWithSets
): ExerciseInDay | undefined {
	// `hasOwn`, because the day comes from the device and could be a name such as "constructor".
	const trainedDay = Object.hasOwn(days, setupDay) ? [days[setupDay]] : [];
	const entries = [...trainedDay, ...Object.values(days)]
		.map((day) => day.exercises.filter((entry) => entry.exercise === exercise))
		.find((matches) => matches.length > 0);
	if (!entries) return undefined;

	// A day can list an exercise twice. The second time it was done goes with the second entry.
	const earlierPlaces = new Set(
		sets
			.filter((set) => !set.isWarmup && set.exercise === exercise && set.position < position)
			.map((set) => set.position)
	);
	return entries[Math.min(earlierPlaces.size, entries.length - 1)];
}

const isNew = ({ active, proposed }: { active: PlannedTarget; proposed: PlannedTarget }) =>
	active.kind === 'startingWeightNeeded' || proposed.kind === 'startingWeightNeeded';

function isSameTarget(active: PlannedTarget, proposed: PlannedTarget): boolean {
	if (active.kind !== 'target' || proposed.kind !== 'target') return active.kind === proposed.kind;
	return (
		isSameWeight(active.weightKg, proposed.weightKg) &&
		active.aimReps === proposed.aimReps &&
		active.flag === proposed.flag
	);
}

function outcomeOf(counts: {
	sessionCount: number;
	comparedCount: number;
	differenceCount: number;
}): ReplayedOutcome {
	if (counts.sessionCount === 0) return 'noHistory';
	if (counts.comparedCount === 0) return 'nothingCompared';
	return counts.differenceCount > 0 ? 'targetsDiffer' : 'sameTargets';
}

/** Exercises that only the proposal has, and that aren't in any of the person's history. */
function addedAndNeverDone(
	{ active, proposed, exerciseNames }: ReplayInput,
	sessions: readonly SessionWithSets[]
): NewExercise[] {
	const alreadyKnown = new Set([
		...exerciseIdsIn(active),
		...sessions.flatMap(({ sets }) =>
			sets.filter((set) => !set.isWarmup).map((set) => set.exercise)
		)
	]);
	return [...new Set(exerciseIdsIn(proposed))]
		.filter((exercise) => !alreadyKnown.has(exercise))
		.map((exercise) => {
			const exerciseName = exerciseNames.get(exercise) ?? exercise;
			const sentence = addedExerciseSentence(exerciseName);
			return { exercise, exerciseName, firstDone: null, sentence };
		});
}

const exerciseIdsIn = ({ programme }: Setup): string[] =>
	Object.values(programme.days).flatMap((day) => day.exercises.map(({ exercise }) => exercise));
