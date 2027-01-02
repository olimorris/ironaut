/** Puts together what History shows, from the server's history and what's on this device. */

import type { SessionWithSets, WorkoutSession, WorkoutSet } from '#lib/history/index.ts';
import type { PickableExercise } from '#lib/ui/ExercisePicker.svelte';
import type { WeightUnit } from '#lib/weight.ts';
import {
	confirmedBeforeRead,
	mergeHistory,
	type MergedSession,
	type ReadFromServer
} from '#lib/workout/merge-history.ts';
import { localDate } from '#lib/workout/rotation.ts';
import type { DeviceSession, WorkoutStorage } from '#lib/workout/storage.ts';
import { formatDate, weekdayLetter } from './history-text.ts';

export interface HistoryListData extends ReadFromServer {
	accountId: number;
	weightUnit: WeightUnit;
	/** Whether the server has any workouts, whatever the filter is. */
	hasWorkouts: boolean;
	/** Every exercise that's in the server's history. */
	doneExerciseIds: readonly string[];
	/** All of the person's, hidden ones too. */
	exercises: readonly PickableExercise[];
	/** The exercise that `workouts` was filtered to. */
	filterId: string | null;
	workouts: readonly (SessionWithSets & { dayName: string })[];
}

export interface HistoryWorkoutData extends ReadFromServer {
	accountId: number;
	weightUnit: WeightUnit;
	session: WorkoutSession;
	dayName: string;
	exercises: readonly ListedExercise[];
}

export interface ListedExercise {
	/** Its place and its ID, which only together are unique in a workout. */
	key: string;
	position: number;
	name: string;
	sets: WorkoutSet[];
}

export type SendState = 'waiting' | 'refused' | null;

export interface ListedWorkout {
	id: string;
	date: string;
	dayName: string;
	/** Each exercise once, in the order the opened workout lists them. */
	exercises: { id: string; name: string; topSet: WorkoutSet | null }[];
	filteredSets: { set: WorkoutSet; sendState: SendState }[];
	sendState: SendState;
}

const UNKNOWN_EXERCISE = 'Unknown exercise';

export const sendStateText = (state: SendState) =>
	state && { waiting: 'Waiting to send', refused: 'Refused by the server' }[state];

/** The list, newest first. `storage` is null until the page is in the browser. */
export function listWorkouts(
	data: HistoryListData,
	onDevice: readonly DeviceSession[],
	storage: WorkoutStorage | null
) {
	const names = new Map(data.exercises.map(({ id, name }) => [id, name]));
	const nameOf = (id: string) => names.get(id) ?? UNKNOWN_EXERCISE;
	const dayNames = new Map(data.workouts.map(({ id, dayName }) => [id, dayName]));
	const merged = mergeHistory(data.workouts, onDevice, confirmedBeforeRead(data)).filter(
		({ sets }) => sets.length > 0
	);
	const doneIds = new Set([
		...data.doneExerciseIds,
		...merged.flatMap(({ sets }) => sets.map(({ exercise }) => exercise))
	]);

	const { filterId } = data;
	const matching = filterId
		? merged.filter(({ sets }) => sets.some(({ exercise }) => exercise === filterId))
		: merged;
	const workouts = matching.reverse().map((workout): ListedWorkout => ({
		id: workout.id,
		date: workout.date,
		dayName: dayNames.get(workout.id) ?? dayNameOnDevice(workout, storage),
		exercises: exerciseIdsByPlace(workout.sets, nameOf).map((id) => ({
			id,
			name: nameOf(id),
			topSet: topSet(workout.sets.filter(({ exercise }) => exercise === id))
		})),
		filteredSets: workout.sets
			.filter(({ exercise }) => exercise === filterId)
			.map((set) => ({ set, sendState: sendStateOf(set.id, workout) })),
		sendState: sendStateOfWorkout(workout)
	}));
	return {
		hasWorkouts: data.hasWorkouts || merged.length > 0,
		// A hidden exercise was still done, so it can still be picked here.
		doneExercises: data.exercises
			.filter(({ id }) => doneIds.has(id))
			.map((exercise) => ({ ...exercise, isHidden: false }))
			.sort((a, b) => a.name.localeCompare(b.name)),
		filterName: filterId && nameOf(filterId),
		workouts
	};
}

/** Each once, in the order the opened workout lists them. */
const exerciseIdsByPlace = (sets: readonly WorkoutSet[], nameOf: (id: string) => string) => [
	...new Set(groupByExercise(sets, nameOf).map(({ sets }) => sets[0].exercise))
];

/** The heaviest set that isn't a warm-up, and of two as heavy the one with more full reps. */
function topSet(sets: readonly WorkoutSet[]): WorkoutSet | null {
	const [top] = sets
		.filter(({ isWarmup }) => !isWarmup)
		.sort((a, b) => b.weightKg - a.weightKg || b.fullReps - a.fullReps);
	return top ?? null;
}

export interface StripDay {
	date: string;
	letter: string;
	dayOfMonth: number;
	/** The name shown under the day, which is the later one's. Null if there was no workout. */
	shownName: string | null;
	/** The full date and every workout's name, for a screen reader. */
	spoken: string;
}

/**
 * The seven days that end today, oldest first. `today` is the date where the person is, and
 * `workouts` are newest first, as `listWorkouts` gives them.
 */
export function lastSevenDays(workouts: readonly ListedWorkout[], today: Date): StripDay[] {
	return [6, 5, 4, 3, 2, 1, 0].map((daysAgo) => {
		// At noon, so that a day when the clocks change is still one day.
		const time = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, 12);
		const date = localDate(time);
		const names = workouts.filter((workout) => workout.date === date).map(({ dayName }) => dayName);
		return {
			date,
			letter: weekdayLetter(date),
			dayOfMonth: time.getDate(),
			shownName: names[0] ?? null,
			spoken: [formatDate(date), names.toReversed().join(', ')].filter(Boolean).join(': ')
		};
	});
}

/** One workout, with what's on the device added. */
export function openHistoryWorkout(
	data: HistoryWorkoutData,
	onDevice: readonly DeviceSession[],
	storage: WorkoutStorage | null
) {
	const { session } = data;
	const names = new Map<string, string>();
	for (const { id, name } of storage?.readSavedData()?.exercises ?? []) names.set(id, name);
	for (const { name, sets } of data.exercises) names.set(sets[0].exercise, name);

	const fromServer = { ...session, sets: data.exercises.flatMap(({ sets }) => sets) };
	const itsOwn = onDevice.filter((entry) => entry.session.id === session.id);
	const [workout] = mergeHistory([fromServer], itsOwn, confirmedBeforeRead(data));
	return {
		exercises: groupByExercise(workout.sets, (id) => names.get(id) ?? UNKNOWN_EXERCISE),
		setCount: workout.sets.length,
		sendStateOfSet: (setId: string) => sendStateOf(setId, workout)
	};
}

/**
 * An exercise done twice in one workout has two places in it, and is listed twice. Two exercises can
 * also share a place, such as when one was swapped for the other.
 */
export function groupByExercise(
	sets: readonly WorkoutSet[],
	nameOf: (exerciseId: string) => string
): ListedExercise[] {
	const exercises = new Map<string, ListedExercise>();
	for (const set of sets) {
		const { position, exercise } = set;
		const key = `${position} ${exercise}`;
		const listed = exercises.get(key) ?? { key, position, name: nameOf(exercise), sets: [] };
		listed.sets.push(set);
		exercises.set(key, listed);
	}
	return [...exercises.values()].sort((a, b) => a.position - b.position);
}

/** The list from what's on the device. Null if nothing has been downloaded, or there's no history. */
export function savedHistoryList(
	storage: WorkoutStorage,
	filterId: string | null
): HistoryListData | null {
	const saved = storage.readSavedData();
	if (!saved) return null;
	const { exercises, history, weightUnit, changeIdsConfirmedBefore } = saved;
	const workouts = history
		.filter(({ sets }) => sets.length > 0)
		.map((session) => ({ ...session, dayName: dayNameOnDevice(session, storage) }));
	const data = {
		accountId: storage.accountId,
		weightUnit,
		changeIdsConfirmedBefore,
		hasWorkouts: workouts.length > 0,
		doneExerciseIds: workouts.flatMap(({ sets }) => sets.map(({ exercise }) => exercise)),
		exercises,
		filterId,
		workouts
	};
	return listWorkouts(data, storage.readSessions(), storage).hasWorkouts ? data : null;
}

/** One workout from what's on the device. Null if it isn't there. */
export function savedHistoryWorkout(
	storage: WorkoutStorage,
	sessionId: string
): HistoryWorkoutData | null {
	const saved = storage.readSavedData();
	const downloaded = saved?.history.find(({ id }) => id === sessionId);
	const onDevice = storage.readSessions().find(({ session }) => session.id === sessionId);
	const found = downloaded ?? (onDevice && { ...onDevice.session, sets: [] });
	if (!found) return null;

	const { sets, ...session } = found;
	const names = new Map(saved?.exercises.map(({ id, name }) => [id, name]));
	const data = {
		accountId: storage.accountId,
		weightUnit: saved?.weightUnit ?? 'kg',
		changeIdsConfirmedBefore: saved?.changeIdsConfirmedBefore ?? [],
		session,
		dayName: dayNameOnDevice(session, storage),
		exercises: groupByExercise(sets, (id) => names.get(id) ?? UNKNOWN_EXERCISE)
	};
	const { setCount } = openHistoryWorkout(data, onDevice ? [onDevice] : [], storage);
	return setCount > 0 ? data : null;
}

/** From the setup on the device. If it doesn't have the day, its key is all there is. */
function dayNameOnDevice({ id, setupDay }: WorkoutSession, storage: WorkoutStorage | null): string {
	const inProgress = storage?.readWorkout();
	const setup =
		inProgress?.session.id === id ? inProgress.setup : storage?.readLastWorkingSetup()?.setup;
	const days = setup?.programme.days ?? {};
	return Object.hasOwn(days, setupDay) ? days[setupDay].name : setupDay;
}

function sendStateOf(setId: string, workout: MergedSession): SendState {
	if (workout.refusedSetIds.has(setId)) return 'refused';
	return workout.waitingSetIds.has(setId) ? 'waiting' : null;
}

function sendStateOfWorkout({ waitingSetIds, refusedSetIds }: MergedSession): SendState {
	if (waitingSetIds.size > 0) return 'waiting';
	return refusedSetIds.size > 0 ? 'refused' : null;
}
