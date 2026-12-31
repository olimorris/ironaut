import type { ExerciseInDay, Setup } from '#lib/setup/index.ts';

/**
 * A setup's days in plain English, in the order they're first trained. `exerciseNames` has each
 * exercise's name by its ID.
 */
export function describeDays(
	{ programme }: Setup,
	exerciseNames: ReadonlyMap<string, string>
): { name: string; exercises: { name: string; target: string }[] }[] {
	// A day can be in the rotation twice, or not at all.
	const dayKeys = new Set([...programme.rotation, ...Object.keys(programme.days)]);
	return [...dayKeys].map((dayKey) => {
		const day = programme.days[dayKey];
		const exercises = day.exercises.map((exercise) => ({
			name: exerciseNames.get(exercise.exercise) ?? exercise.exercise,
			target: describeTarget(exercise)
		}));
		return { name: day.name, exercises };
	});
}

/** Such as "3 sets of 6 to 10 reps". */
function describeTarget({ sets, repRange: [min, max], toFailure }: ExerciseInDay) {
	const setCount = sets === 1 ? '1 set' : `${sets} sets`;
	const singleRepCount = min === 1 ? '1 rep' : `${min} reps`;
	const reps = min === max ? singleRepCount : `${min} to ${max} reps`;
	const ending = toFailure ? ', to failure' : '';
	return `${setCount} of ${reps}${ending}`;
}
