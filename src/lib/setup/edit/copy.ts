import type { Day, Setup } from '../schema';

/** Copies the setup, lets `change` alter the copy, and returns it. */
export function changedCopy(setup: Setup, change: (copy: Setup) => void): Setup {
	const copy = structuredClone(setup);
	change(copy);
	return copy;
}

export function findWorkout(setup: Setup, workoutKey: string): Day {
	const { days } = setup.programme;
	if (!Object.hasOwn(days, workoutKey)) throw new Error(`No workout has the key "${workoutKey}"`);
	return days[workoutKey];
}

/** Throws if the list has nothing at `index`. */
export function checkIndex(list: readonly unknown[], index: number) {
	if (!Number.isInteger(index) || index < 0 || index >= list.length) {
		throw new Error(`There is nothing at index ${index}`);
	}
}

/** Takes the item at `from` out of the list, and puts it back so that it ends up at `to`. */
export function moveItem(list: unknown[], from: number, to: number) {
	checkIndex(list, from);
	checkIndex(list, to);
	const [item] = list.splice(from, 1);
	list.splice(to, 0, item);
}
