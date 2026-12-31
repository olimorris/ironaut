import type { ExerciseInDay, ProgressionRule, RuleCondition, RuleResult } from '../setup';
import { heaviestAtOrBelow, lightestOf, nextWeightUp } from './available-weights';
import {
	countDeclines,
	countSessionsAtLatestWeight,
	resultsInAnyPlace,
	type PastSession,
	type SessionResult
} from './history';

export type NextTargetInput = {
	/** The exercise's entry in the setup. */
	exercise: Pick<ExerciseInDay, 'exercise' | 'sets' | 'repRange'>;
	/** The rule list that the exercise's `progression` names. */
	rules: readonly ProgressionRule[];
	equipment: string;
	/** The exercise's place in the workout, from 1. */
	position: number;
	/** Past sessions, oldest first. Sets of other exercises and equipment are ignored. */
	history: readonly PastSession[];
	/** The weights available on the equipment, in any order. */
	availableWeightsKg: readonly number[];
};

export type Target = {
	kind: 'target';
	weightKg: number;
	aimReps: number;
	/** The name of a message in the setup's `voice`. Left out when the rule has no flag. */
	flag?: string;
};

export type NextTarget = Target | { kind: 'startingWeightNeeded' };

type RepRange = ExerciseInDay['repRange'];

/** What the conditions are checked against. */
type Progress = {
	latest: SessionResult;
	programmedSets: number;
	repRange: RepRange;
	declines: number;
	sessionsAtWeight: number;
};

/** Works out the next target for one exercise from its progression rules. */
export function nextTarget(input: NextTargetInput): NextTarget {
	const { exercise, rules, equipment, position, history, availableWeightsKg } = input;
	const place = { exercise: exercise.exercise, equipment, position };
	const results = resultsInAnyPlace(history, place);
	const latest = results.at(-1);
	if (!latest) {
		return { kind: 'startingWeightNeeded' };
	}

	const { then } = firstMatchingRule(rules, {
		latest,
		programmedSets: exercise.sets,
		repRange: exercise.repRange,
		declines: countDeclines(history, place),
		sessionsAtWeight: countSessionsAtLatestWeight(results)
	});

	const target: Target = {
		kind: 'target',
		weightKg: nextWeight(then.weight, latest.weightKg, availableWeightsKg),
		aimReps: nextAimReps(then.aimReps, latest, exercise.repRange)
	};
	return then.flag === undefined ? target : { ...target, flag: then.flag };
}

function firstMatchingRule(rules: readonly ProgressionRule[], progress: Progress): ProgressionRule {
	const matchingRule = rules.find(({ when }) => when === undefined || allHold(when, progress));
	if (!matchingRule) {
		// `validateSetup` rejects these lists, so the caller passed one it hadn't validated.
		throw new Error('No progression rule matched. The last rule must not have a `when`');
	}
	return matchingRule;
}

function allHold(condition: RuleCondition, progress: Progress): boolean {
	const { allSetsAtLeast, anySetBelow, declines, sessionsAtWeight } = condition;
	if (allSetsAtLeast !== undefined && !everySetReached(allSetsAtLeast, progress)) {
		return false;
	}
	if (anySetBelow !== undefined && everySetReached(anySetBelow, progress)) {
		return false;
	}
	if (declines !== undefined && progress.declines < declines) {
		return false;
	}
	return sessionsAtWeight === undefined || progress.sessionsAtWeight >= sessionsAtWeight;
}

function everySetReached(
	threshold: NonNullable<RuleCondition['allSetsAtLeast']>,
	{ latest, programmedSets, repRange }: Progress
): boolean {
	// A programmed set that is missing, or was done lighter, counts as falling short.
	if (latest.fullReps.length < programmedSets) {
		return false;
	}
	const thresholdReps = resolveReps(threshold, repRange);
	return latest.fullReps.every((reps) => reps >= thresholdReps);
}

function resolveReps(reps: number | 'range.min' | 'range.max', [min, max]: RepRange): number {
	if (reps === 'range.min') {
		return min;
	}
	return reps === 'range.max' ? max : reps;
}

function nextWeight(
	change: RuleResult['weight'],
	latestKg: number,
	availableWeightsKg: readonly number[]
): number {
	if (change === 'hold') {
		return latestKg;
	}
	if (change === 'increase') {
		return nextWeightUp(latestKg, availableWeightsKg) ?? latestKg;
	}
	const reducedKg = latestKg * (1 - change.reduce / 100);
	return (
		heaviestAtOrBelow(reducedKg, availableWeightsKg) ?? lightestOf(availableWeightsKg) ?? latestKg
	);
}

function nextAimReps(
	aimReps: RuleResult['aimReps'],
	latest: SessionResult,
	repRange: RepRange
): number {
	if (aimReps === 'last+1') {
		return Math.min(...latest.fullReps) + 1;
	}
	return resolveReps(aimReps ?? 'range.min', repRange);
}
