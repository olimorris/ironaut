import { afterEach, describe, expect, test, vi } from 'vitest';
import { toKg } from '#lib/weight.ts';
import { readStrongExport, type LeftOut } from './index.ts';

const HEADINGS = [
	'Date',
	'Workout Name',
	'Duration',
	'Exercise Name',
	'Set Order',
	'Weight',
	'Reps',
	'Distance',
	'Seconds',
	'Notes',
	'Workout Notes',
	'RPE'
];

type Cells = Partial<Record<string, string>>;

const DEFAULTS: Cells = {
	Date: '28/11/2026 12:18',
	'Workout Name': 'Push',
	Duration: '39m',
	'Exercise Name': 'Bench Press (Barbell)',
	'Set Order': '1',
	Weight: '70',
	Reps: '5',
	Distance: '0',
	Seconds: '0'
};

const quote = (value: string) =>
	/[\t,;"\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

function makeFile(rows: Cells[], separator = '\t', headings = HEADINGS) {
	const lines = rows.map((row) =>
		headings.map((heading) => quote({ ...DEFAULTS, ...row }[heading] ?? '')).join(separator)
	);
	return [headings.join(separator), ...lines].join('\n') + '\n';
}

function read(text: string, unit: 'kg' | 'lb' = 'kg') {
	const result = readStrongExport(text, unit);
	if (!result.ok) throw new Error(result.problem);
	return result;
}

const setsOf = (rows: Cells[]) =>
	read(makeFile(rows)).workouts.flatMap((workout) =>
		workout.exercises.flatMap((exercise) => exercise.sets)
	);

const nothingLeftOut: LeftOut = {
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

afterEach(() => {
	vi.unstubAllEnvs();
});

describe('the file', () => {
	const rows: Cells[] = [
		{ Notes: 'Slow, "paused"; felt\tgood\nsecond line', 'Workout Name': 'Push, heavy; "A"' },
		{ 'Workout Name': 'Push, heavy; "A"', 'Set Order': '2' }
	];
	const expected = read(makeFile(rows));

	test('reads quoted values that hold separators, quotes and line breaks', () => {
		expect(expected.workouts).toHaveLength(1);
		expect(expected.workouts[0].name).toBe('Push, heavy; "A"');
		expect(expected.workouts[0].exercises[0].sets).toHaveLength(2);
		expect(expected.leftOut.setNotes).toBe(1);
		expect(expected.unreadableRows).toEqual([]);
	});

	test.each([',', ';'])('reads the same when split by "%s"', (separator) => {
		expect(read(makeFile(rows, separator))).toEqual(expected);
	});

	test('finds columns by heading, in any order', () => {
		expect(read(makeFile(rows, ',', HEADINGS.toReversed()))).toEqual(expected);
	});

	test('ignores a byte order mark and Windows line endings', () => {
		const text = '\uFEFF' + makeFile(rows).replaceAll('\n', '\r\n');
		expect(read(text)).toEqual(expected);
	});

	test('treats a missing optional column as empty', () => {
		const headings = ['Date', 'Workout Name', 'Exercise Name', 'Set Order', 'Weight', 'Reps'];
		expect(read(makeFile([{}], '\t', headings)).leftOut).toEqual(nothingLeftOut);
	});

	test.each(['', '\uFEFF', '\r\n\r\n'])('says that an empty file is empty', (text) => {
		expect(readStrongExport(text, 'kg')).toEqual({ ok: false, problem: 'This file is empty.' });
	});

	test('names the missing headings', () => {
		const headings = HEADINGS.filter((heading) => !['Date', 'Reps'].includes(heading));
		expect(readStrongExport(makeFile([{}], ',', headings), 'kg')).toEqual({
			ok: false,
			problem: "This isn't a Strong export Ironaut can read. It has no Date or Reps heading."
		});
	});

	test('refuses the newer Strong layout', () => {
		expect(readStrongExport('Date,Workout,Exercise,Set,Weight (lb),Reps\n', 'lb').ok).toBe(false);
	});
});

describe('dates', () => {
	test.each(['UTC', 'Pacific/Auckland', 'America/Los_Angeles'])(
		'keeps the local time when the machine is in %s',
		(timeZone) => {
			vi.stubEnv('TZ', timeZone);
			const { workouts } = read(
				makeFile([{}, { Date: '2026-11-29 12:18:00' }, { Date: '27/09/2026 02:30' }])
			);
			expect(workouts.map((workout) => workout.startedAt)).toEqual([
				'2026-11-28T12:18:00',
				'2026-11-29T12:18:00',
				'2026-09-27T02:30:00'
			]);
		}
	);

	test('reads slash dates day first', () => {
		const { workouts } = read(makeFile([{ Date: '03/04/2026 07:05' }]));
		expect(workouts[0].startedAt).toBe('2026-04-03T07:05:00');
	});
});

describe('workouts', () => {
	test('groups rows by date and name, in the order of the file', () => {
		const squat = { 'Exercise Name': 'Squat (Barbell)' };
		const { workouts } = read(
			makeFile([
				{ Date: '30/11/2026 08:00' },
				{ Date: '30/11/2026 08:00', ...squat },
				{ Date: '30/11/2026 08:00', Reps: '3' },
				{},
				{ 'Workout Name': 'Legs', ...squat }
			])
		);
		const set = { weightKg: 70, reps: 5, isWarmUp: false, reachedFailure: false };
		expect(workouts).toEqual([
			{
				name: 'Push',
				startedAt: '2026-11-30T08:00:00',
				exercises: [
					{ name: 'Bench Press (Barbell)', sets: [set] },
					{ name: 'Squat (Barbell)', sets: [set] },
					{ name: 'Bench Press (Barbell)', sets: [{ ...set, reps: 3 }] }
				]
			},
			{
				name: 'Push',
				startedAt: '2026-11-28T12:18:00',
				exercises: [{ name: 'Bench Press (Barbell)', sets: [set] }]
			},
			{
				name: 'Legs',
				startedAt: '2026-11-28T12:18:00',
				exercises: [{ name: 'Squat (Barbell)', sets: [set] }]
			}
		]);
	});

	test('handles each Set Order value', () => {
		const { workouts, leftOut, unreadableRows } = read(
			makeFile(
				['W', '1', 'F', 'D', 'Rest Timer', 'Note', 'X', ''].map((value) => ({
					'Set Order': value
				}))
			)
		);
		const marks = workouts[0].exercises[0].sets.map((set) => [set.isWarmUp, set.reachedFailure]);
		expect(marks).toEqual([
			[true, false],
			[false, false],
			[false, true],
			[false, false]
		]);
		expect(leftOut).toEqual({
			...nothingLeftOut,
			restTimerRows: 1,
			noteRows: 1,
			dropSetMarks: 1
		});
		expect(unreadableRows).toEqual([
			{ row: 8, message: 'Set Order "X" isn\'t a kind of set Ironaut knows' },
			{ row: 9, message: 'Set Order is empty' }
		]);
	});
});

describe('numbers', () => {
	test('converts weights with toKg without rounding them', () => {
		const { workouts } = read(makeFile([{ Weight: '45' }]), 'lb');
		expect(workouts[0].exercises[0].sets[0].weightKg).toBe(toKg(45, 'lb'));
	});

	test.each([
		['\t', '62.5'],
		['\t', '62,5'],
		[';', '62,5'],
		[',', '62.5']
	])('reads the weight split by "%s" and written %s', (separator, weight) => {
		const { workouts } = read(makeFile([{ Weight: weight }], separator));
		expect(workouts[0].exercises[0].sets[0].weightKg).toBe(62.5);
	});

	test('reads a quoted decimal comma in a comma file', () => {
		const text = makeFile([{ Weight: '62,5' }], ',');
		expect(text).toContain('"62,5"');
		expect(read(text).workouts[0].exercises[0].sets[0].weightKg).toBe(62.5);
	});

	test('reads whole reps with a decimal, and empty cells as 0', () => {
		expect(setsOf([{ Reps: '8.0' }, { Weight: '', Reps: '' }])).toMatchObject([
			{ reps: 8 },
			{ weightKg: 0, reps: 0 }
		]);
	});
});

describe('what is left out', () => {
	test('leaves out sets with only a distance or time, and what would then be empty', () => {
		const { workouts, leftOut } = read(
			makeFile([
				{},
				{ 'Exercise Name': 'Running', Reps: '0', Distance: '2.5', Notes: 'wet' },
				{ Date: '29/11/2026 09:00', 'Exercise Name': 'Plank', Reps: '', Seconds: '60' }
			])
		);
		expect(workouts).toHaveLength(1);
		expect(workouts[0].exercises).toHaveLength(1);
		expect(leftOut).toEqual({ ...nothingLeftOut, distanceOrTimeSets: 2 });
	});

	test('counts what is dropped from the sets that are kept', () => {
		const note = { 'Workout Notes': 'Busy gym' };
		const { leftOut } = read(
			makeFile([
				{ ...note, Distance: '10', Seconds: '30', Notes: 'wide grip', RPE: '8' },
				{ ...note, Distance: '0.0', Seconds: '45', RPE: '9' },
				{ ...note, Date: '29/11/2026 09:00' }
			])
		);
		expect(leftOut).toEqual({
			...nothingLeftOut,
			distances: 1,
			times: 2,
			setNotes: 1,
			workoutNotes: 2,
			rpes: 2
		});
	});
});

describe('unreadable rows', () => {
	test.each<[Cells, string]>([
		[{ Date: '31/04/2026 10:00' }, 'Date "31/04/2026 10:00" isn\'t a date and time'],
		[{ Date: '28/11/2026 25:00' }, 'Date "28/11/2026 25:00" isn\'t a date and time'],
		[{ Date: 'yesterday' }, 'Date "yesterday" isn\'t a date and time'],
		[{ Weight: 'heavy' }, 'Weight "heavy" isn\'t a weight'],
		[{ Reps: '8.5' }, 'Reps "8.5" isn\'t a whole number'],
		[{ 'Exercise Name': '' }, 'Exercise Name is empty']
	])('reports %o and reads the other rows', (cells, message) => {
		const { workouts, unreadableRows } = read(makeFile([{}, cells, {}]));
		expect(unreadableRows).toEqual([{ row: 3, message }]);
		expect(workouts[0].exercises[0].sets).toHaveLength(2);
	});

	test('numbers rows as a spreadsheet does', () => {
		const text = makeFile([{ Notes: 'two\nlines' }, { Reps: 'x' }]);
		expect(read(text).unreadableRows[0].row).toBe(3);
	});

	test('reports a quote that is never closed', () => {
		const text = makeFile([{}]) + '"28/11/2026 12:18\tPush\n';
		expect(read(text).unreadableRows).toEqual([
			{ row: 3, message: expect.stringContaining('never closed') }
		]);
	});
});
