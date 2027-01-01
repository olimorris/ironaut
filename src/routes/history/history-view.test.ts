import { describe, expect, test } from 'vitest';
import type { WorkoutSession, WorkoutSet } from '#lib/history/index.ts';
import type { PickableExercise } from '#lib/ui/ExercisePicker.svelte';
import type { DeviceSession, DeviceSet } from '#lib/workout/storage.ts';
import { listWorkouts, openHistoryWorkout, type HistoryListData } from './history-view.ts';

const session: WorkoutSession = {
	id: 'session',
	date: '2026-12-30',
	startedAt: '2026-12-30T10:00:00.000Z',
	setupDay: 'push'
};

const workoutSet = (id: string, change: Partial<WorkoutSet> = {}): WorkoutSet => ({
	id,
	sessionId: session.id,
	exercise: 'bench',
	equipment: 'barbell',
	position: 1,
	weightKg: 60,
	fullReps: 8,
	partialReps: 0,
	restPauseReps: 0,
	isWarmup: false,
	reachedFailure: false,
	setupRevision: 1,
	completedAt: '2026-12-30T10:05:00.000Z',
	...change
});

const READ_AT = '2026-12-30T12:00:00.500Z';
/** Before and after the page's data was read. The device knows these only to the second. */
const EARLIER = '2026-12-30T11:59:59.000Z';
const SAME_SECOND = '2026-12-30T12:00:00.000Z';

const fromServer = (...sets: WorkoutSet[]): HistoryListData => ({
	accountId: 1,
	weightUnit: 'kg',
	readAt: READ_AT,
	hasWorkouts: sets.length > 0,
	doneExerciseIds: sets.map(({ exercise }) => exercise),
	exercises: [],
	filterId: 'bench',
	workouts: sets.length > 0 ? [{ ...session, dayName: 'Push', sets }] : []
});

const onDevice = (...sets: DeviceSet[]): DeviceSession[] => [
	{ session, isConfirmed: true, sets, undoneSets: [] }
];

/** The reps of each set shown, and how it's marked. */
const shownSets = (data: HistoryListData, device: DeviceSession[]) =>
	listWorkouts(data, device, null).workouts.flatMap(({ filteredSets }) =>
		filteredSets.map(({ set, sendState }) => [set.fullReps, sendState])
	);

const edit = { id: 'edit', editedAt: '2026-12-30T11:00:00.000Z' };
const corrected = workoutSet('a', { fullReps: 9 });

describe('the list', () => {
	test('adds a waiting set to a workout the server has, and marks both', () => {
		const later = workoutSet('b', { fullReps: 7, completedAt: '2026-12-30T10:06:00.000Z' });
		const data = fromServer(workoutSet('a'));
		const device = onDevice({ set: later, isConfirmed: false });

		expect(shownSets(data, device)).toEqual([
			[8, null],
			[7, 'waiting']
		]);
		expect(listWorkouts(data, device, null).workouts).toMatchObject([{ sendState: 'waiting' }]);
	});

	test('has a set once if the server has it but the device never heard', () => {
		const device = onDevice({ set: workoutSet('a'), isConfirmed: false });

		expect(shownSets(fromServer(workoutSet('a')), device)).toEqual([[8, 'waiting']]);
	});

	test('has a set that was sent after the page read the history', () => {
		const device = onDevice({ set: workoutSet('a'), isConfirmed: true, confirmedAt: SAME_SECOND });

		expect(shownSets(fromServer(), device)).toEqual([[8, null]]);
	});

	test('leaves out a set that another device has removed since it was sent', () => {
		const device = onDevice({ set: workoutSet('a'), isConfirmed: true, confirmedAt: EARLIER });

		expect(shownSets(fromServer(), device)).toEqual([]);
	});

	test.each([
		['waiting', { isConfirmed: false }, 9],
		['sent after the page read the history', { isConfirmed: true, confirmedAt: SAME_SECOND }, 9],
		['sent before it', { isConfirmed: true, confirmedAt: EARLIER }, 8]
	])('with an edit that is %s', (_, state, reps) => {
		const device = onDevice({ set: corrected, edit, ...state });

		const shown = shownSets(fromServer(workoutSet('a')), device);
		expect(shown.map(([fullReps]) => fullReps)).toEqual([reps]);
	});

	test('leaves out a workout whose only set is waiting to be removed', () => {
		const removed = { set: workoutSet('a'), removal: edit, isConfirmed: false };
		const device = [{ session, isConfirmed: true, sets: [], undoneSets: [removed] }];

		expect(shownSets(fromServer(workoutSet('a')), device)).toEqual([]);
	});
});

describe("the exercises on a workout's card", () => {
	/** A set of an exercise, by its place in the workout and the minute it was done. */
	const done = (exercise: string, position: number, minute: number) =>
		workoutSet(`${exercise} ${position} ${minute}`, {
			exercise,
			position,
			completedAt: `2026-12-30T10:0${minute}:00.000Z`
		});
	const listed = (data: HistoryListData, device: DeviceSession[] = []) =>
		listWorkouts({ ...data, filterId: null }, device, null).workouts[0].exerciseNames;
	const named = (data: HistoryListData): HistoryListData => ({
		...data,
		exercises: ['bench', 'dip', 'fly'].map((id) => ({ id, name: id }) as PickableExercise)
	});

	test('are by their place in the workout when sets were done out of order', () => {
		const data = named(fromServer(done('fly', 3, 1), done('bench', 1, 2), done('dip', 2, 3)));

		expect(listed(data)).toEqual(['bench', 'dip', 'fly']);
	});

	test('include those with sets only on the device, in a workout done in order', () => {
		const data = named(fromServer(done('bench', 1, 1)));
		const device = onDevice(
			{ set: done('dip', 2, 2), isConfirmed: false },
			{ set: done('fly', 3, 3), isConfirmed: false }
		);

		expect(listed(data, device)).toEqual(['bench', 'dip', 'fly']);
	});

	test('have an exercise done in two places once, at its first place', () => {
		const data = named(fromServer(done('bench', 3, 1), done('dip', 2, 2), done('bench', 1, 3)));

		expect(listed(data)).toEqual(['bench', 'dip']);
	});
});

test('a workout keeps the names the server gave, and marks a refused set', () => {
	const { exercises, sendStateOfSet } = openHistoryWorkout(
		{
			accountId: 1,
			weightUnit: 'kg',
			readAt: READ_AT,
			session,
			dayName: 'Push',
			exercises: [{ key: '1 bench', position: 1, name: 'Bench Press', sets: [workoutSet('a')] }]
		},
		onDevice({ set: workoutSet('b'), isConfirmed: false, refusal: 'No' }),
		null
	);

	expect(exercises).toMatchObject([{ name: 'Bench Press', sets: [{ id: 'a' }, { id: 'b' }] }]);
	expect([sendStateOfSet('a'), sendStateOfSet('b')]).toEqual([null, 'refused']);
});
