import type { Setup } from '../schema';
import { changedCopy, findWorkout, moveItem } from './copy';

/**
 * Adds an empty workout, last in the rotation. Its key is never one from `usedWorkoutKeys`, the keys
 * in the person's history, or it would be shown that history. Nor is it one from `openedSetup`, the
 * setup as it was before any edits: a workout removed since then may still get history before the
 * save, and the server would take a new workout with its key for the old one.
 */
export function addWorkout(
	setup: Setup,
	name: string,
	openedSetup: Setup,
	usedWorkoutKeys: ReadonlySet<string>
): { setup: Setup; workoutKey: string } {
	const takenKeys = new Set([
		...Object.keys(setup.programme.days),
		...Object.keys(openedSetup.programme.days),
		...usedWorkoutKeys
	]);
	const workoutKey = unusedKey(name, takenKeys);
	const added = changedCopy(setup, ({ programme }) => {
		programme.days[workoutKey] = { name, exercises: [] };
		programme.rotation.push(workoutKey);
	});
	return { setup: added, workoutKey };
}

/** Changes only the name. History refers to the key, so that stays. */
export function renameWorkout(setup: Setup, workoutKey: string, name: string): Setup {
	return changedCopy(setup, (copy) => {
		findWorkout(copy, workoutKey).name = name;
	});
}

/**
 * Moves one place in the rotation. A workout can have several places, and the others stay in order.
 * `from` and `to` are indexes in `programme.rotation`.
 */
export function moveInRotation(setup: Setup, from: number, to: number): Setup {
	return changedCopy(setup, ({ programme }) => moveItem(programme.rotation, from, to));
}

/** Removes the workout and all its places in the rotation, unless that would empty the rotation. */
export function removeWorkout(
	setup: Setup,
	workoutKey: string
): { setup: Setup } | { problem: string } {
	const { name } = findWorkout(setup, workoutKey);
	const rotation = setup.programme.rotation.filter((key) => key !== workoutKey);
	if (rotation.length === 0) {
		return {
			problem: `${name} is the only workout in your rotation. Add another before removing it.`
		};
	}

	const removed = changedCopy(setup, ({ programme }) => {
		delete programme.days[workoutKey];
		programme.rotation = rotation;
	});
	return { setup: removed };
}

/** A readable key made from the name, numbered if it's taken, such as `push-2`. */
function unusedKey(name: string, takenKeys: ReadonlySet<string>): string {
	const slug = name
		.normalize('NFKD')
		.replace(/\p{Mark}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
	// A name with no Latin letters or digits leaves nothing. A key of only digits would jump ahead of
	// the others in `programme.days`, because of how JavaScript orders an object's keys.
	const isOnlyDigits = /^[0-9]*$/.test(slug);
	const base = isOnlyDigits ? ['workout', slug].filter(Boolean).join('-') : slug;

	let key = base;
	for (let number = 2; takenKeys.has(key); number++) {
		key = `${base}-${number}`;
	}
	return key;
}
