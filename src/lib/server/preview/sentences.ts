import { isSameWeight } from '../../rules/available-weights.ts';
import type { Target } from '../../rules/index.ts';
import { fillMessage, type WeightUnit } from '../../voice/index.ts';
import type { PlannedTarget, ReplayedOutcome, ReplayInput, SessionExercise } from './replay.ts';

const countOf = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

export function summarise(
	outcome: ReplayedOutcome,
	sessionCount: number,
	differenceCount: number
): string {
	const sessions = sessionCount === 1 ? 'the last session' : `the last ${sessionCount} sessions`;
	switch (outcome) {
		case 'noHistory':
			return "There's no workout history to replay yet.";
		case 'nothingCompared':
			return `No targets could be compared in ${sessions}.`;
		case 'sameTargets':
			return `No targets would have changed in ${sessions}.`;
		case 'targetsDiffer':
			return `${countOf(differenceCount, 'target')} would have changed in ${sessions}.`;
	}
}

export const addedExerciseSentence = (exerciseName: string) =>
	`${exerciseName}: new in this proposal and never done before, so it needs a starting weight.`;

/** The sentences that can be said about one exercise in one session. */
export function sentencesFor(
	done: SessionExercise,
	sessionExercises: readonly SessionExercise[],
	{ equipmentNames, unit }: Pick<ReplayInput, 'equipmentNames' | 'unit'>
) {
	const equipmentName = equipmentNames.get(done.equipment) ?? 'unknown equipment';
	const timesDone = sessionExercises.filter(({ exercise }) => exercise === done.exercise).length;
	const place = timesDone > 1 ? ` (exercise ${done.position}, ${equipmentName})` : '';
	const subject = `${done.exerciseName}${place} on ${dateText(done.date)}`;

	return {
		firstTime: () =>
			`${subject}: the first time on this equipment (${equipmentName}), so there was no earlier session to set a target from.`,
		equipmentRemoved: () =>
			`${subject}: not compared, because its equipment (${equipmentName}) has been removed.`,
		difference: (targets: { active: PlannedTarget; proposed: PlannedTarget }) =>
			`${subject}: ${differenceText(targets, unit)}.`
	};
}

/** Such as "29 Dec 2026". The date has no time zone, so it's read and written as UTC. */
const dateText = (date: string) =>
	new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date));

function differenceText(
	{ active, proposed }: { active: PlannedTarget; proposed: PlannedTarget },
	unit: WeightUnit
): string {
	if (proposed.kind !== 'target') {
		const lost = active.kind === 'target' ? ` instead of ${targetText(active, unit)}` : '';
		return `this would have set no target${lost}, because the proposal doesn't include the exercise`;
	}
	if (active.kind !== 'target') {
		return `this would have set ${targetText(proposed, unit)}. The current setup doesn't include the exercise`;
	}

	const parts = [
		...numbersText(active, proposed, unit),
		...(active.flag === proposed.flag
			? []
			: [`shown ${messageText(proposed)} instead of ${messageText(active)}`])
	];
	return `this would have ${parts.join(', and ')}`;
}

/** The weight and reps, if either differs. */
function numbersText(active: Target, proposed: Target, unit: WeightUnit): string[] {
	const activeWeight = weightText(active.weightKg, unit);
	const proposedWeight = weightText(proposed.weightKg, unit);
	const sameWeight = isSameShownWeight(active.weightKg, proposed.weightKg, unit);
	if (active.aimReps === proposed.aimReps) {
		return sameWeight ? [] : [`set ${proposedWeight} instead of ${activeWeight}`];
	}
	if (sameWeight) {
		const reps = `${countOf(proposed.aimReps, 'rep')} instead of ${active.aimReps}`;
		return [`aimed for ${reps} at ${proposedWeight}`];
	}
	return [`set ${targetText(proposed, unit)} instead of ${targetText(active, unit)}`];
}

/** Also true of weights that differ but read the same, because a person can't tell them apart. */
export const isSameShownWeight = (firstKg: number, secondKg: number, unit: WeightUnit) =>
	isSameWeight(firstKg, secondKg) || weightText(firstKg, unit) === weightText(secondKg, unit);

const targetText = ({ weightKg, aimReps }: Target, unit: WeightUnit) =>
	`${weightText(weightKg, unit)} for ${countOf(aimReps, 'rep')}`;

/** `fillMessage` is what converts and formats weights, so previews show them as the app does. */
const weightText = (weightKg: number, unit: WeightUnit) =>
	fillMessage('{weight}', { weightKg, aimReps: 0, exercise: '' }, unit);

/** The name is quoted because an agent may have chosen it. */
const messageText = ({ flag }: Target) =>
	flag === undefined ? 'no message' : `the message ${JSON.stringify(flag)}`;
