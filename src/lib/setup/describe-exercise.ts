import type { ExerciseInDay } from './schema';

// Wording shared by the places that describe an exercise in plain English.

/** Such as "rest of 90 seconds after every set". */
export function describeRest(restSeconds: NonNullable<ExerciseInDay['restSeconds']>): string {
	const isSameForEverySet = typeof restSeconds === 'number';
	const rests = isSameForEverySet ? [restSeconds] : restSeconds;
	const unit = rests.at(-1) === 1 ? 'second' : 'seconds';
	const when = isSameForEverySet ? 'after every set' : 'after each set in turn';
	return `rest of ${joinWithAnd(rests.map(String))} ${unit} ${when}`;
}

/** `partnerNames` are the other exercises in the superset, such as "in a superset with Dip". */
export const describeSuperset = (partnerNames: readonly string[]) =>
	`in a superset with ${joinWithAnd(partnerNames)}`;

function joinWithAnd(items: readonly string[]): string {
	if (items.length < 2) return items.join('');
	return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}
