import { formatWeight } from './target-text.ts';
import type { PreviousSet, WorkoutValues } from './types.ts';

/** Such as "28 Dec 2026". */
export const formatDay = (date: string) =>
	new Date(date).toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		timeZone: 'UTC'
	});

/**
 * A session's sets, with one line for each run of sets at the same weight, such as
 * "80 kg x 8, 7, 6 + 2 partials".
 */
export function setLines(sets: readonly PreviousSet[], unit: WorkoutValues['unit']): string[] {
	const runs: { weight: number; reps: string[] }[] = [];
	for (const set of sets) {
		const latest = runs.at(-1);
		if (latest?.weight === set.weight) {
			latest.reps.push(repsText(set));
		} else {
			runs.push({ weight: set.weight, reps: [repsText(set)] });
		}
	}
	return runs.map(({ weight, reps }) => `${formatWeight(weight, unit)} x ${reps.join(', ')}`);
}

/** Full reps, then any recorded beside them. */
function repsText({ reps, partials, restPauseReps }: PreviousSet): string {
	let text = String(reps);
	if (restPauseReps) {
		text += ` + ${restPauseReps} rest-pause`;
	}
	if (partials) {
		const noun = partials === 1 ? 'partial' : 'partials';
		text += ` + ${partials} ${noun}`;
	}
	return text;
}
