// What the review of a waiting proposal shows besides the list of changes: a short form of a simple
// change, and the lines of the setup file that change.

import { isDeepStrictEqual } from 'node:util';
import type { ExerciseInDay, Setup } from '#lib/setup/index.ts';
import { describeReps, describeSets } from './describe-setup.ts';

/** A change that a heading and its before and after values say in full. */
export interface ShortChange {
	heading: string;
	now: string;
	after: string;
}

export interface FileLine {
	/** A `gap` stands for unchanged lines that are left out. */
	kind: 'same' | 'removed' | 'added' | 'gap';
	text: string;
}

/** The fields of an exercise that have a short form, and how each one's value reads. */
const SHORT_FIELDS = {
	sets: ({ sets }: ExerciseInDay) => describeSets(sets),
	repRange: ({ repRange }: ExerciseInDay) => describeReps(repRange)
};

/**
 * The short form of the change from `before` to `after`, if all that differs is one exercise's rep
 * range or number of sets. Otherwise null, and also null if a heading couldn't tell which exercise
 * it means: the day has it twice, or another day that has it shares the day's name.
 */
export function findShortChange(
	before: Setup,
	after: Setup,
	exerciseNames: ReadonlyMap<string, string>
): ShortChange | null {
	const days = Object.entries(before.programme.days);
	for (const [dayKey, day] of days) {
		for (const [index, exercise] of day.exercises.entries()) {
			const proposed = after.programme.days[dayKey]?.exercises[index];
			if (!proposed) return null;
			for (const field of ['sets', 'repRange'] as const) {
				if (isDeepStrictEqual(exercise[field], proposed[field])) continue;

				const onlyThis = structuredClone(before);
				onlyThis.programme.days[dayKey].exercises[index] = {
					...exercise,
					[field]: proposed[field]
				};
				if (!isDeepStrictEqual(onlyThis, after)) return null;

				const isSameExercise = (other: ExerciseInDay) => other.exercise === exercise.exercise;
				const daysWithIt = days.filter(([, { exercises }]) => exercises.some(isSameExercise));
				const isAmbiguous =
					day.exercises.filter(isSameExercise).length > 1 ||
					daysWithIt.filter(([, { name }]) => name === day.name).length > 1;
				if (isAmbiguous) return null;

				const name = exerciseNames.get(exercise.exercise) ?? exercise.exercise;
				const where = daysWithIt.length > 1 ? ` in ${day.name}` : '';
				const describe = SHORT_FIELDS[field];
				return {
					heading: `${describe(proposed)} on ${name}${where}`,
					now: describe(exercise),
					after: describe(proposed)
				};
			}
		}
	}
	return null;
}

/** How many unchanged lines show on each side of a changed one. */
const CONTEXT = 3;

/**
 * The most lines to remove and add that are matched up one by one. The work grows with its square,
 * so past it everything between the first and last change shows as replaced.
 */
const MOST_EDITS = 2000;

/** The lines that differ between two setups as formatted JSON, with a little around them. */
export function diffSetupFiles(before: Setup, after: Setup): FileLine[] {
	const linesOf = (setup: unknown) => JSON.stringify(setup, null, 2).split('\n');
	// The same keys in another order change nothing, so they mustn't show as changed lines.
	const lines = diffLines(linesOf(before), linesOf(withKeyOrderOf(after, before)));
	return nearChanges(lines);
}

/** A copy of `value` whose keys come in the order `model` has them, with any new ones last. */
function withKeyOrderOf(value: unknown, model: unknown): unknown {
	if (Array.isArray(value)) {
		const models = Array.isArray(model) ? model : [];
		return value.map((item, index) => withKeyOrderOf(item, models[index]));
	}
	if (!isObject(value)) return value;

	const known = isObject(model) ? model : {};
	const keys = new Set([
		...Object.keys(known).filter((key) => Object.hasOwn(value, key)),
		...Object.keys(value)
	]);
	return Object.fromEntries([...keys].map((key) => [key, withKeyOrderOf(value[key], known[key])]));
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null;

const linesAs = (kind: FileLine['kind'], texts: string[]) => texts.map((text) => ({ kind, text }));

function diffLines(before: string[], after: string[]): FileLine[] {
	let start = 0;
	while (start < before.length && before[start] === after[start]) start++;
	let end = 0;
	const shortest = Math.min(before.length, after.length) - start;
	while (end < shortest && before.at(-1 - end) === after.at(-1 - end)) end++;

	const removed = before.slice(start, before.length - end);
	const added = after.slice(start, after.length - end);
	const middle = shortestEdit(removed, added) ?? [
		...linesAs('removed', removed),
		...linesAs('added', added)
	];
	return [
		...linesAs('same', before.slice(0, start)),
		...middle,
		...linesAs('same', before.slice(before.length - end))
	];
}

/** Myers' diff. Null if it takes more than `MOST_EDITS` removed and added lines. */
function shortestEdit(before: string[], after: string[]): FileLine[] | null {
	const most = Math.min(before.length + after.length, MOST_EDITS);
	// A diagonal is `x - y`. `reached` has the furthest `x` on each, at `diagonal + centre`.
	const centre = most + 1;
	const reached = new Int32Array(2 * most + 3);
	/** What `reached` held before each number of edits, for the diagonals that number can use. */
	const history: Int32Array[] = [];

	for (let edits = 0; edits <= most; edits++) {
		history.push(reached.slice(centre - edits - 1, centre + edits + 2));
		for (let diagonal = -edits; diagonal <= edits; diagonal += 2) {
			const isAddition =
				diagonal === -edits ||
				(diagonal !== edits && reached[centre + diagonal - 1] < reached[centre + diagonal + 1]);
			let x = isAddition ? reached[centre + diagonal + 1] : reached[centre + diagonal - 1] + 1;
			let y = x - diagonal;
			while (x < before.length && y < after.length && before[x] === after[y]) {
				x++;
				y++;
			}
			reached[centre + diagonal] = x;
			if (x >= before.length && y >= after.length) return traceBack(before, after, history);
		}
	}
	return null;
}

/** Follows `shortestEdit`'s path from the end back to the start. */
function traceBack(before: string[], after: string[], history: Int32Array[]): FileLine[] {
	const lines: FileLine[] = [];
	let x = before.length;
	let y = after.length;
	for (let edits = history.length - 1; edits >= 0; edits--) {
		const reachedOn = (diagonal: number) => history[edits][diagonal + edits + 1];
		const diagonal = x - y;
		const isAddition =
			diagonal === -edits ||
			(diagonal !== edits && reachedOn(diagonal - 1) < reachedOn(diagonal + 1));
		const previous = isAddition ? diagonal + 1 : diagonal - 1;
		const previousX = reachedOn(previous);
		const previousY = previousX - previous;
		while (x > previousX && y > previousY) {
			lines.push({ kind: 'same', text: before[--x] });
			y--;
		}
		if (edits === 0) break;
		if (isAddition) lines.push({ kind: 'added', text: after[--y] });
		else lines.push({ kind: 'removed', text: before[--x] });
	}
	return lines.reverse();
}

/** Leaves out unchanged lines far from any change, with one `gap` between the parts kept. */
function nearChanges(lines: FileLine[]): FileLine[] {
	const isKept = new Array<boolean>(lines.length).fill(false);
	lines.forEach(({ kind }, index) => {
		if (kind !== 'same') isKept.fill(true, Math.max(0, index - CONTEXT), index + CONTEXT + 1);
	});

	const kept: FileLine[] = [];
	let isAfterGap = false;
	lines.forEach((line, index) => {
		if (!isKept[index]) {
			isAfterGap = kept.length > 0;
			return;
		}
		if (isAfterGap) kept.push({ kind: 'gap', text: '…' });
		isAfterGap = false;
		kept.push(line);
	});
	return kept;
}
