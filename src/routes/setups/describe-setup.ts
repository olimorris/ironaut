import {
	describeRest,
	describeSuperset,
	findSupersetPartners,
	type Day,
	type ExerciseInDay,
	type Setup
} from '#lib/setup/index.ts';

/**
 * A setup's days in plain English, in the order they're first trained. `exerciseNames` has each
 * exercise's name by its ID.
 */
export function describeDays(
	{ programme }: Setup,
	exerciseNames: ReadonlyMap<string, string>
): { name: string; exercises: { name: string; target: string }[] }[] {
	const nameOf = ({ exercise }: ExerciseInDay) => exerciseNames.get(exercise) ?? exercise;
	// A day can be in the rotation twice, or not at all.
	const dayKeys = new Set([...programme.rotation, ...Object.keys(programme.days)]);
	return [...dayKeys].map((dayKey) => {
		const day = programme.days[dayKey];
		const exercises = day.exercises.map((exercise, index) => ({
			name: nameOf(exercise),
			target: [describeTarget(exercise), ...describeExtras(day, index, nameOf)].join(', ')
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

/** The exercise's superset, rest and note, leaving out any it doesn't have. */
function describeExtras(
	{ exercises }: Day,
	index: number,
	nameOf: (exercise: ExerciseInDay) => string
): string[] {
	const { note, restSeconds, superset } = exercises[index];
	const extras: string[] = [];
	if (superset !== undefined) {
		const partners = findSupersetPartners(exercises, index).map((partner) => exercises[partner]);
		extras.push(describeSuperset(partners.map(nameOf)));
	}
	if (restSeconds !== undefined) extras.push(describeRest(restSeconds));
	if (note !== undefined) extras.push(`note: "${note}"`);
	return extras;
}
