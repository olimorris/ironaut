// Every workout here is made up.

import 'fake-indexeddb/auto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { ACCOUNT_HEADER } from '#lib/offline/format.ts';
import { toPastSessions, type WorkoutSet } from '#lib/history/index.ts';
import { nextTarget } from '#lib/rules/index.ts';
import { defaultSetup, type Setup } from '#lib/setup/index.ts';
import { readStrongExport, type StrongExercise, type StrongWorkout } from '#lib/strong/index.ts';
import { nextDay } from '#lib/workout/rotation.ts';
import { loadWorkouts, workoutsSaved, WorkoutStorage } from '#lib/workout/storage.ts';
import { openToday, receiveTodayData } from '#lib/workout/today.ts';
import { toTodayData, type TodayPageData } from '#lib/workout/today/screen.ts';
import { load as loadToday } from '../../../routes/+page.server.ts';
import { load as loadHistory } from '../../../routes/history/+page.server.ts';
import type { User } from '../auth/accounts.ts';
import { addAccount } from '../auth/testing.ts';
import { openDatabase, type Db } from '../db/index.ts';
import { setupRevisions } from '../db/schema.ts';
import { createTestDb } from '../db/testing.ts';
import { addEquipment, listEquipment } from '../equipment/index.ts';
import { createCustomExercise, listUserExercises } from '../exercises/index.ts';
import { editSet, readHistory, readSetVersions } from '../history/index.ts';
import { readOfflineDownload } from '../offline/index.ts';
import {
	previewStrongImport,
	saveStrongImport,
	type ExerciseChoice,
	type StrongImportInput
} from './index.ts';

let db: Db;
let ann: User;
let ben: User;

vi.mock(import('../db/index.ts'), async (original) => ({ ...(await original()), getDb: () => db }));

beforeEach(async () => {
	db = createTestDb();
	ann = await addAccount(db, 'Ann');
	ben = await addAccount(db, 'Ben');
});

const BENCH = 'Bench Press (Barbell)';
const SQUAT = 'Squat (Barbell)';
const CARRY = 'Sandbag Carry';

type SetValues = Partial<StrongExercise['sets'][number]>;

const exercise = (name: string, ...sets: SetValues[]): StrongExercise => ({
	name,
	sets: (sets.length > 0 ? sets : [{}]).map((values) => ({
		weightKg: 60,
		reps: 8,
		isWarmUp: false,
		reachedFailure: false,
		...values
	}))
});

const workout = (
	startedAt: string,
	name = 'Push',
	exercises: StrongExercise[] = [exercise(BENCH)]
): StrongWorkout => ({ name, startedAt, exercises });

const existing = (exerciseId: string): ExerciseChoice => ({ kind: 'existing', exerciseId });
const leaveOut: ExerciseChoice = { kind: 'leaveOut' };
const newCarry: ExerciseChoice = {
	kind: 'new',
	exercise: { name: 'Sandbag Carry', equipment: 'bodyweight', mainMuscles: ['abs'] }
};

const usualChoices = {
	[BENCH]: existing('barbell-bench-press'),
	[SQUAT]: existing('barbell-squat'),
	[CARRY]: newCarry
};

function input(
	workouts: StrongWorkout[],
	choices: Record<string, ExerciseChoice> = usualChoices,
	timeZone = 'Europe/Oslo'
): StrongImportInput {
	return { workouts, choices: new Map(Object.entries(choices)), timeZone };
}

function save(given: StrongImportInput, user = ann) {
	const result = saveStrongImport(db, user.id, given);
	if ('errors' in result) throw new Error(JSON.stringify(result.errors));
	return result.counts;
}

const EVERY_DATE = { from: '0000-01-01', to: '9999-12-31' };
const history = (user = ann) => readHistory(db, user.id, EVERY_DATE);
const customExercises = () => listUserExercises(db, ann.id).filter(({ isCustom }) => isCustom);
const barbell = () => listEquipment(db, ann.id).find(({ type }) => type === 'barbell')!.id;

function useSetup(setup: Setup) {
	listEquipment(db, ann.id);
	db.insert(setupRevisions).values({ userId: ann.id, revision: 2, setup }).run();
}

/** A made-up history with a different date for each workout. */
function manyWorkouts(count: number, exercisesFor: (number: number) => StrongExercise[]) {
	return Array.from({ length: count }, (_, number) => {
		const startedAt = new Date(Date.UTC(2021, 0, 1, 17) + number * 24 * 60 * 60 * 1000);
		return workout(startedAt.toISOString().slice(0, 19), 'Push', exercisesFor(number));
	});
}

describe('saveStrongImport', () => {
	test('stores every value of each workout', () => {
		const counts = save(
			input(
				[
					workout('2026-07-01T00:30:00', 'Evening lift', [
						exercise(BENCH, { weightKg: 20, reps: 10, isWarmUp: true }, { weightKg: 61.23496995 }),
						exercise(CARRY, { weightKg: 0 }),
						exercise(SQUAT, { reps: 5, reachedFailure: true }),
						exercise(BENCH, { reps: 6 })
					])
				],
				{ ...usualChoices, [CARRY]: leaveOut }
			)
		);

		expect(counts).toEqual({
			newWorkouts: 1,
			newSets: 4,
			existingWorkouts: 0,
			leftOutExercises: [{ name: CARRY, sets: 1 }]
		});
		const [session, ...others] = history();
		expect(others).toEqual([]);
		expect(session).toMatchObject({
			date: '2026-07-01',
			startedAt: '2026-06-30T22:30:00.000Z',
			setupDay: 'Evening lift'
		});
		const set = {
			id: expect.any(String),
			sessionId: session.id,
			exercise: 'barbell-bench-press',
			equipment: barbell(),
			position: 1,
			weightKg: 60,
			fullReps: 8,
			partialReps: 0,
			restPauseReps: 0,
			isWarmup: false,
			reachedFailure: false,
			setupRevision: 1,
			completedAt: session.startedAt
		};
		expect(session.sets).toEqual([
			{ ...set, weightKg: 20, fullReps: 10, isWarmup: true },
			{ ...set, weightKg: 61.23496995 },
			{ ...set, exercise: 'barbell-squat', position: 3, fullReps: 5, reachedFailure: true },
			{ ...set, position: 4, fullReps: 6 }
		]);
		expect(history(ben)).toEqual([]);
	});

	test('reads what readStrongExport gives', () => {
		const file = [
			'Date,Workout Name,Exercise Name,Set Order,Weight,Reps',
			`2026-11-28 12:18:00,Push,${BENCH},W,20,10`,
			`2026-11-28 12:18:00,Push,${BENCH},F,60,8`
		].join('\n');
		const read = readStrongExport(file, 'kg');
		if (!read.ok) throw new Error(read.problem);

		save(input(read.workouts));

		expect(history()[0]).toMatchObject({
			date: '2026-11-28',
			startedAt: '2026-11-28T11:18:00.000Z',
			setupDay: 'push',
			sets: [
				{ isWarmup: true, reachedFailure: false },
				{ isWarmup: false, reachedFailure: true }
			]
		});
	});

	// These IDs are already in people's histories, so they mustn't change (docs/adr/T103).
	test('makes the IDs from the date, time and name, and the set’s place among all the sets', () => {
		const workouts = [workout('2026-11-28T12:18:00', 'Push', [exercise(CARRY), exercise(BENCH)])];

		save(input(workouts, { ...usualChoices, [CARRY]: leaveOut }));

		const [session] = history();
		// The hashes of "strong_import 2026-11-28T12:18:00 Push", and of the same with " set 1".
		expect(session.id).toBe('a61d7c71-2f7f-8ed6-8eb3-8d30232179a4');
		expect(session.sets.map(({ id }) => id)).toEqual(['cf2f933f-39a8-83f2-8b56-1658a741d628']);
	});

	test('adds nothing for workouts it has, whatever the choices and time zone', () => {
		const first = [workout('2026-11-01T18:00:00'), workout('2026-11-03T18:00:00')];
		save(input(first));
		const before = history();

		const again = input(first, { [BENCH]: newCarry }, 'Pacific/Auckland');

		expect(save(again)).toEqual({
			newWorkouts: 0,
			newSets: 0,
			existingWorkouts: 2,
			leftOutExercises: []
		});
		expect(save(input(first, { [BENCH]: leaveOut }))).toMatchObject({ existingWorkouts: 2 });
		expect(history()).toEqual(before);
		expect(customExercises()).toEqual([]);

		const newer = input([...first, workout('2026-11-05T18:00:00')]);
		expect(save(newer)).toMatchObject({ newWorkouts: 1, newSets: 1, existingWorkouts: 2 });
		expect(history().map(({ date }) => date)).toEqual(['2026-11-01', '2026-11-03', '2026-11-05']);
	});

	test('keeps corrected and removed sets, and their edit logs', () => {
		const given = input([
			workout('2026-11-01T18:00:00', 'Push', [exercise(BENCH, {}, { reps: 7 })])
		]);
		save(given);
		const [corrected, removed] = history()[0].sets;
		const edit = (set: WorkoutSet, isRemoved: boolean) =>
			editSet(db, ann.id, {
				id: crypto.randomUUID(),
				editedAt: '2026-12-01T10:00:00.000Z',
				isRemoved,
				set
			});
		edit({ ...corrected, fullReps: 12 }, false);
		edit(removed, true);
		const read = () => ({
			history: history(),
			logs: [corrected, removed].map(({ id }) => readSetVersions(db, ann.id, id))
		});
		const before = read();

		save(given);

		expect(read()).toEqual(before);
		expect(history()[0].sets).toMatchObject([{ id: corrected.id, fullReps: 12 }]);
	});

	test('does not store a workout with every exercise left out, so a later import can', () => {
		const workouts = [workout('2026-11-01T18:00:00')];

		expect(save(input(workouts, { [BENCH]: leaveOut }))).toEqual({
			newWorkouts: 0,
			newSets: 0,
			existingWorkouts: 0,
			leftOutExercises: [{ name: BENCH, sets: 1 }]
		});
		expect(history()).toEqual([]);

		expect(save(input(workouts))).toMatchObject({ newWorkouts: 1 });
	});

	test('picks each exercise’s equipment from the history before the import', async () => {
		const spare = addEquipment(db, ann.id, {
			name: 'Spare bar',
			type: 'barbell',
			weights: { listKg: [20] }
		});
		save(input([workout('2026-11-01T18:00:00')]));
		const first = barbell();
		const [set] = history()[0].sets;
		editSet(db, ann.id, {
			id: crypto.randomUUID(),
			editedAt: '2026-11-02T10:00:00.000Z',
			isRemoved: false,
			set: { ...set, equipment: spare.id }
		});

		// An older workout too, which would be the history's first if it counted.
		save(
			input([
				workout('2026-10-01T18:00:00', 'Push', [exercise(BENCH), exercise(SQUAT)]),
				workout('2026-11-03T18:00:00')
			])
		);

		const used = history().map(({ sets }) => sets.map(({ equipment }) => equipment));
		expect(used).toEqual([[spare.id, first], [spare.id], [spare.id]]);
	});

	test('stores "none" when they have no equipment of the type', () => {
		for (const { id } of listEquipment(db, ann.id)) {
			db.$client.prepare('UPDATE equipment SET removed_at = 1 WHERE id = ?').run(id);
		}

		save(input([workout('2026-11-01T18:00:00')]));

		expect(history()[0].sets[0].equipment).toBe('none');
	});

	test('makes a new exercise once, however many workouts use it', () => {
		const workouts = manyWorkouts(3, () => [exercise(CARRY), exercise(CARRY)]);

		save(input(workouts));

		const [added, ...others] = customExercises();
		expect(others).toEqual([]);
		expect(added).toMatchObject({ name: 'Sandbag Carry', equipment: 'bodyweight' });
		const sets = history().flatMap((session) => session.sets);
		expect(new Set(sets.map((set) => set.exercise))).toEqual(new Set([added.id]));
		const bodyweight = listEquipment(db, ann.id).find(({ type }) => type === 'bodyweight')!;
		expect(sets[0].equipment).toBe(bodyweight.id);
	});

	test('makes no new exercise that no added workout uses', () => {
		const old = workout('2026-11-01T18:00:00', 'Push', [exercise(BENCH), exercise(CARRY)]);
		save(input([old], { ...usualChoices, [CARRY]: leaveOut }));

		save(input([old, workout('2026-11-03T18:00:00')]));

		expect(customExercises()).toEqual([]);
	});

	test('stores nothing if a late part fails', () => {
		db.$client.exec(
			`CREATE TRIGGER fail_late BEFORE INSERT ON workout_sets WHEN NEW.full_reps = 99
			BEGIN SELECT RAISE(ABORT, 'late failure'); END`
		);
		const workouts = [
			workout('2026-11-01T18:00:00', 'Push', [exercise(CARRY)]),
			workout('2026-11-03T18:00:00', 'Push', [exercise(BENCH, {}, { reps: 99 })])
		];

		expect(() => saveStrongImport(db, ann.id, input(workouts))).toThrow();

		expect(history()).toEqual([]);
		expect(customExercises()).toEqual([]);
	});

	test.each([
		['a name with no choice', {}, 'choices["Sandbag Carry"]'],
		[
			'an unknown exercise ID',
			{ [CARRY]: existing('moon-press') },
			'choices["Sandbag Carry"].exerciseId'
		],
		[
			'an invalid new exercise',
			{
				[CARRY]: {
					kind: 'new',
					exercise: { name: ' ', equipment: 'bodyweight', mainMuscles: ['abs'] }
				}
			},
			'choices["Sandbag Carry"].exercise.name'
		]
	] satisfies [string, Record<string, ExerciseChoice>, string][])(
		'refuses %s, and says which',
		(_, choices, path) => {
			const workouts = [workout('2026-11-01T18:00:00', 'Push', [exercise(BENCH), exercise(CARRY)])];
			const given = input(workouts, { [BENCH]: existing('barbell-bench-press'), ...choices });

			for (const run of [previewStrongImport, saveStrongImport]) {
				expect(run(db, ann.id, given)).toEqual({
					errors: [{ path, message: expect.any(String) }]
				});
			}
			expect(history()).toEqual([]);
			expect(customExercises()).toEqual([]);
		}
	);

	test('refuses an invalid time zone, and says so', () => {
		const given = input([workout('2026-11-01T18:00:00')], usualChoices, 'Europe/Atlantis');

		expect(saveStrongImport(db, ann.id, given)).toEqual({
			errors: [{ path: 'timeZone', message: expect.stringContaining('Europe/Atlantis') }]
		});
		expect(history()).toEqual([]);
	});

	test("refuses another person's exercise", () => {
		const added = createCustomExercise(db, ben.id, {
			requestId: 'one',
			name: 'Ben press',
			equipment: 'barbell',
			mainMuscles: ['chest']
		});
		if ('errors' in added) throw new Error(JSON.stringify(added.errors));

		const given = input([workout('2026-11-01T18:00:00')], {
			[BENCH]: existing(added.exercise.id)
		});

		expect(saveStrongImport(db, ann.id, given)).toHaveProperty('errors');
		expect(history()).toEqual([]);
	});

	test('refuses a weight that history cannot hold, and says which set', () => {
		const given = input([
			workout('2026-11-01T18:00:00', 'Push', [exercise(BENCH, { weightKg: 2001 })])
		]);

		expect(saveStrongImport(db, ann.id, given)).toEqual({
			errors: [
				{ path: `choices["${BENCH}"]`, message: expect.stringContaining('on 2026-11-01 is over') }
			]
		});
		expect(history()).toEqual([]);
	});
});

describe('previewStrongImport', () => {
	test('gives the counts that saving then gives, and adds nothing', () => {
		save(input([workout('2026-11-01T18:00:00')]));
		const before = history();
		const given = input(
			[
				workout('2026-11-01T18:00:00'),
				workout('2026-11-03T18:00:00', 'Push', [exercise(CARRY, {}, {}), exercise(SQUAT, {}, {})])
			],
			{ ...usualChoices, [SQUAT]: leaveOut }
		);

		const preview = previewStrongImport(db, ann.id, given);

		expect(preview).toEqual({
			counts: {
				newWorkouts: 1,
				newSets: 2,
				existingWorkouts: 1,
				leftOutExercises: [{ name: SQUAT, sets: 2 }]
			}
		});
		expect(history()).toEqual(before);
		expect(customExercises()).toEqual([]);
		expect(saveStrongImport(db, ann.id, given)).toEqual(preview);
	});
});

describe('after an import', () => {
	async function todayView() {
		const device = new Map<string, string>();
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => device.get(key) ?? null,
			setItem: (key: string, value: string) => void device.set(key, value),
			removeItem: (key: string) => void device.delete(key),
			key: (index: number) => [...device.keys()][index] ?? null,
			get length() {
				return device.size;
			}
		});
		vi.stubGlobal('indexedDB', new IDBFactory());
		// Only asked who's signed in, when the device doesn't know whose it is.
		vi.stubGlobal(
			'fetch',
			async () => new Response('ok', { headers: { [ACCOUNT_HEADER]: String(ann.id) } })
		);
		onTestFinished(async () => {
			await workoutsSaved();
			vi.unstubAllGlobals();
		});
		await loadWorkouts();
		const storage = new WorkoutStorage(ann.id);
		const loaded = await loadToday({ locals: { user: ann } } as never);
		const data = toTodayData(loaded as TodayPageData);
		receiveTodayData(storage, data);
		return openToday(storage, data, new Date('2026-12-31T12:00:00Z'));
	}

	test('gives a target from the imported sets, on the equipment the app would pick', () => {
		const day = defaultSetup.programme.days.push;
		const entry = day.exercises[0];
		const sets = Array.from({ length: entry.sets }, () => ({
			weightKg: 60,
			reps: entry.repRange[0]
		}));

		save(
			input([workout('2026-11-01T18:00:00', 'Push', [exercise(BENCH, ...sets)])], {
				[BENCH]: existing(entry.exercise)
			})
		);

		const equipment = listEquipment(db, ann.id).find(
			({ type }) =>
				type === listUserExercises(db, ann.id).find(({ id }) => id === entry.exercise)!.equipment
		)!.id;
		const target = nextTarget({
			exercise: entry,
			rules: defaultSetup.progression[entry.progression],
			equipment,
			position: 1,
			history: toPastSessions(history()),
			availableWeightsKg: [55, 60, 65]
		});
		expect(target).toMatchObject({ kind: 'target', weightKg: 60 });
	});

	test('gives the day after one named like a day in the setup', async () => {
		const { programme } = defaultSetup;
		const [first, second] = programme.rotation;
		const name = programme.days[first].name.toUpperCase();

		save(input([workout('2026-12-29T18:00:00', name)]));

		expect(history()[0].setupDay).toBe(first);
		expect(nextDay(programme, [history()[0].setupDay])).toBe(second);
		expect((await todayView()).nextDay.key).toBe(second);
	});

	test('takes the first of two days with the same name', () => {
		const setup = structuredClone(defaultSetup);
		const [first, second] = Object.keys(setup.programme.days);
		setup.programme.days[second].name = setup.programme.days[first].name;
		useSetup(setup);

		save(input([workout('2026-12-29T18:00:00', setup.programme.days[first].name)]));

		expect(history()[0]).toMatchObject({ setupDay: first, sets: [{ setupRevision: 2 }] });
	});

	test('keeps another name, which Today and history cope with', async () => {
		const { programme } = defaultSetup;
		const [first] = programme.rotation;

		save(
			input([
				workout('2026-12-27T18:00:00', programme.days[first].name),
				workout('2026-12-29T18:00:00', 'Hotel gym')
			])
		);

		expect(history().at(-1)!.setupDay).toBe('Hotel gym');
		expect((await todayView()).nextDay.key).toBe(first);
		const page = (await loadHistory({
			locals: { user: ann },
			url: new URL('http://localhost/history')
		} as never)) as { workouts: { dayName: string }[] };
		expect(page.workouts[0].dayName).toBe('Hotel gym');
	});

	test('sends a device only the history that its targets need', () => {
		const workouts = manyWorkouts(200, (number) => [
			exercise(BENCH, { weightKg: number % 2 ? 60 : 62.5 }),
			// Done once, long ago, which still decides its equipment and target.
			...(number === 0 ? [exercise(SQUAT)] : [])
		]);
		save(input(workouts));

		const sent = readOfflineDownload(db, ann.id).history;

		const all = history();
		expect(all).toHaveLength(200);
		// The first for the squat, and the latest 30 for the next day.
		expect(sent).toEqual([all[0], ...all.slice(-30)]);
	});
});

test('saves years of workouts quickly enough', { timeout: 180_000 }, async () => {
	// On disk, as the app has it.
	const folder = mkdtempSync(join(tmpdir(), 'strong-'));
	db = openDatabase(join(folder, 'ironaut.db'));
	onTestFinished(() => {
		db.$client.close();
		rmSync(folder, { recursive: true });
	});
	ann = await addAccount(db, 'Ann');
	const names = ['One', 'Two', 'Three', 'Four', 'Five'];
	const choices = Object.fromEntries(
		names.map((name) => [name, existing('barbell-bench-press') as ExerciseChoice])
	);
	const workouts = manyWorkouts(1500, () => names.map((name) => exercise(name, {}, {}, {}, {})));

	const started = performance.now();
	const counts = save(input(workouts, choices));
	const seconds = (performance.now() - started) / 1000;

	console.log(`Saved 1,500 workouts with 30,000 sets in ${seconds.toFixed(1)} s`);
	expect(counts).toMatchObject({ newWorkouts: 1500, newSets: 30_000 });
	// The aim is under 10 s. A busy CI machine can be several times slower.
	expect(seconds).toBeLessThan(60);
});
