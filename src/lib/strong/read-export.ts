import { toKg, type WeightUnit } from '#lib/weight.ts';
import { readRows, type Row } from './delimited-text.ts';

export interface StrongSet {
	/** Not rounded. */
	weightKg: number;
	reps: number;
	isWarmUp: boolean;
	reachedFailure: boolean;
}

export interface StrongExercise {
	/** As Strong writes it, such as "Bench Press (Barbell)". */
	name: string;
	sets: StrongSet[];
}

export interface StrongWorkout {
	name: string;
	/** Local time with no offset, such as "2026-11-28T12:18:00". */
	startedAt: string;
	exercises: StrongExercise[];
}

/** How much of the file the workouts don't hold. Each field is a count. */
export interface LeftOut {
	/** Sets with no reps, only a distance or a time. */
	distanceOrTimeSets: number;
	restTimerRows: number;
	noteRows: number;
	/** Drop sets, which are kept as working sets. */
	dropSetMarks: number;
	// The rest were on sets that were kept.
	distances: number;
	times: number;
	setNotes: number;
	/** At most one for each workout. */
	workoutNotes: number;
	rpes: number;
}

export interface UnreadableRow {
	/** As a spreadsheet numbers it: the headings are row 1. */
	row: number;
	message: string;
}

export type StrongImport =
	| { ok: true; workouts: StrongWorkout[]; leftOut: LeftOut; unreadableRows: UnreadableRow[] }
	| { ok: false; problem: string };

const REQUIRED_HEADINGS = [
	'Date',
	'Workout Name',
	'Exercise Name',
	'Set Order',
	'Weight',
	'Reps'
] as const;

type Heading =
	(typeof REQUIRED_HEADINGS)[number] | 'Distance' | 'Seconds' | 'Notes' | 'Workout Notes' | 'RPE';

/** The text of a row's cell under a heading, empty when the file or the row has no such cell. */
type CellReader = (heading: Heading) => string;

interface SetRow {
	workoutName: string;
	startedAt: string;
	exerciseName: string;
	set: StrongSet;
	isDropSet: boolean;
}

export function readStrongExport(text: string, unit: WeightUnit): StrongImport {
	const content = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
	if (content.trim() === '') return { ok: false, problem: 'This file is empty.' };

	const separator = findSeparator(content);
	const [headingRow, ...rows] = readRows(content, separator);
	const headings = headingRow.cells.map((cell) => cell.trim());
	const missing = REQUIRED_HEADINGS.filter((heading) => !headings.includes(heading));
	if (missing.length > 0) {
		const names = new Intl.ListFormat('en', { type: 'disjunction' }).format(missing);
		return {
			ok: false,
			problem: `This isn't a Strong export Ironaut can read. It has no ${names} heading.`
		};
	}

	return readSetRows(rows, headings, unit);
}

/** Whichever of tab, comma and semicolon finds the most of the required headings. */
function findSeparator(content: string): string {
	const countHeadings = (separator: string) => {
		const [headingRow] = readRows(content, separator);
		const cells = headingRow.cells.map((cell) => cell.trim());
		return REQUIRED_HEADINGS.filter((heading) => cells.includes(heading)).length;
	};
	return ['\t', ',', ';'].sort((a, b) => countHeadings(b) - countHeadings(a))[0];
}

function readSetRows(rows: Row[], headings: string[], unit: WeightUnit): StrongImport {
	const workouts = new Map<string, StrongWorkout>();
	const workoutsWithNotes = new Set<StrongWorkout>();
	const unreadableRows: UnreadableRow[] = [];
	const leftOut: LeftOut = {
		distanceOrTimeSets: 0,
		restTimerRows: 0,
		noteRows: 0,
		dropSetMarks: 0,
		distances: 0,
		times: 0,
		setNotes: 0,
		workoutNotes: 0,
		rpes: 0
	};

	for (const [index, { cells, hasUnclosedQuote }] of rows.entries()) {
		// The headings are row 1.
		const row = index + 2;
		if (hasUnclosedQuote) {
			const message =
				"A quote is opened and never closed, so this row and any after it couldn't be read";
			unreadableRows.push({ row, message });
			continue;
		}
		if (cells.every((cell) => cell.trim() === '')) continue;

		const read: CellReader = (heading) => cells[headings.indexOf(heading)]?.trim() ?? '';
		const setOrder = read('Set Order');
		if (setOrder === 'Rest Timer') {
			leftOut.restTimerRows++;
			continue;
		}
		if (setOrder === 'Note') {
			leftOut.noteRows++;
			continue;
		}

		const result = readSetRow(read, unit);
		if ('message' in result) {
			unreadableRows.push({ row, message: result.message });
			continue;
		}

		const hasDistance = isAmount(read('Distance'));
		const hasTime = isAmount(read('Seconds'));
		if (result.set.reps === 0 && (hasDistance || hasTime)) {
			leftOut.distanceOrTimeSets++;
			continue;
		}

		const workout = addSet(workouts, result);
		if (result.isDropSet) leftOut.dropSetMarks++;
		if (hasDistance) leftOut.distances++;
		if (hasTime) leftOut.times++;
		if (read('Notes') !== '') leftOut.setNotes++;
		if (read('RPE') !== '') leftOut.rpes++;
		if (read('Workout Notes') !== '') workoutsWithNotes.add(workout);
	}

	leftOut.workoutNotes = workoutsWithNotes.size;
	return { ok: true, workouts: [...workouts.values()], leftOut, unreadableRows };
}

/** Adds the row's set to its workout, adding the workout and the exercise if they're new. */
function addSet(workouts: Map<string, StrongWorkout>, row: SetRow): StrongWorkout {
	const { workoutName, startedAt, exerciseName, set } = row;
	const key = JSON.stringify([startedAt, workoutName]);
	let workout = workouts.get(key);
	if (!workout) {
		workout = { name: workoutName, startedAt, exercises: [] };
		workouts.set(key, workout);
	}

	const last = workout.exercises.at(-1);
	if (last?.name === exerciseName) {
		last.sets.push(set);
	} else {
		workout.exercises.push({ name: exerciseName, sets: [set] });
	}
	return workout;
}

function readSetRow(read: CellReader, unit: WeightUnit): SetRow | { message: string } {
	const setOrder = read('Set Order');
	const isWorkingSetNumber = /^\d+$/.test(setOrder);
	if (!isWorkingSetNumber && !['W', 'F', 'D'].includes(setOrder)) {
		return { message: describeBadValue('Set Order', setOrder, 'a kind of set Ironaut knows') };
	}

	const startedAt = readLocalTime(read('Date'));
	if (!startedAt) return { message: describeBadValue('Date', read('Date'), 'a date and time') };

	const exerciseName = read('Exercise Name');
	if (exerciseName === '') return { message: 'Exercise Name is empty' };

	const weight = readNumber(read('Weight'));
	if (weight === undefined) {
		return { message: describeBadValue('Weight', read('Weight'), 'a weight') };
	}

	const reps = readNumber(read('Reps'));
	if (reps === undefined || !Number.isInteger(reps)) {
		return { message: describeBadValue('Reps', read('Reps'), 'a whole number') };
	}

	return {
		workoutName: read('Workout Name'),
		startedAt,
		exerciseName,
		set: {
			weightKg: toKg(weight, unit),
			reps,
			isWarmUp: setOrder === 'W',
			reachedFailure: setOrder === 'F'
		},
		isDropSet: setOrder === 'D'
	};
}

const describeBadValue = (heading: Heading, value: string, expected: string) =>
	value === '' ? `${heading} is empty` : `${heading} "${value}" isn't ${expected}`;

/** A number of 0 or more, with a dot or a comma before any decimals. An empty cell is 0. */
function readNumber(cell: string): number | undefined {
	if (cell === '') return 0;
	return /^\d+([.,]\d+)?$/.test(cell) ? Number(cell.replace(',', '.')) : undefined;
}

/** Whether a Distance or Seconds cell holds anything but nothing or zero. */
const isAmount = (cell: string) => readNumber(cell) !== 0;

/**
 * Reads "28/11/2026 12:18" (day first) or "2026-11-28 12:18:00" as "2026-11-28T12:18:00". It keeps
 * the numbers as written, so the machine's time zone makes no difference.
 */
function readLocalTime(cell: string): string | undefined {
	const slashed = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(cell);
	const dashed = /^(\d{4})-(\d{2})-(\d{2}) (\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(cell);
	const match = slashed ?? dashed;
	if (!match) return undefined;

	const [, first, month, third, hour, minute, second = '00'] = match;
	const [year, day] = slashed ? [third, first] : [first, third];
	const pad = (part: string) => part.padStart(2, '0');
	const localTime = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${second}`;

	// A date that doesn't exist, such as 31 April, is refused or comes back as another one.
	const asUtc = new Date(`${localTime}Z`);
	const exists = !Number.isNaN(asUtc.getTime()) && asUtc.toISOString().startsWith(localTime);
	return exists ? localTime : undefined;
}
