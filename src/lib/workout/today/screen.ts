// Everything the Today screen shows, worked out the same way with and without a connection.

import type { SessionWithSets } from '#lib/history/index.ts';
import {
	lastSevenDays,
	listWorkouts,
	type HistoryListData,
	type ListedWorkout,
	type StripDay
} from '../../../routes/history/history-view.ts';
import { formatDate } from '../../../routes/history/history-text.ts';
import type { WorkoutData } from '../active-workout.svelte.ts';
import type { ReadFromServer } from '../merge-history.ts';
import { localDate } from '../rotation.ts';
import type { WorkoutStorage } from '../storage.ts';
import { openToday, toTodaySessions, type TodayData, type TodayView } from '../today.ts';
import {
	openWorkouts,
	previewWorkout,
	type ExercisePreview,
	type WorkoutCard
} from '../workouts.ts';

const RECENT_COUNT = 3;

/** The page's own data, or what the device saved. */
export interface TodayScreenData extends WorkoutData, ReadFromServer {
	accountId: number;
	/** The person's setup as the server sent it, which might be broken. */
	received: TodayData['received'];
}

/** What Today's `load` sends, which also names each session's workout. */
export interface TodayPageData extends Omit<TodayScreenData, 'history'> {
	history: readonly (SessionWithSets & { dayName: string })[];
}

export interface TodayScreen extends TodayView {
	/** Such as "Saturday 2 January". */
	date: string;
	unit: WorkoutData['weightUnit'];
	/** Every workout in the setup, those in the rotation first. */
	workouts: WorkoutCard[];
	/** The exercises of one workout, with their targets and last results. */
	preview: (dayKey: string) => ExercisePreview[];
	/** Monday to Sunday of the week before this one. */
	lastWeek: StripDay[];
	/** The latest finished workouts, newest first. */
	recent: (Pick<ListedWorkout, 'id' | 'dayName'> & { date: string })[];
}

/** What `today.ts` needs from the same data. */
export const toTodayData = (data: TodayScreenData): TodayData => ({
	...data,
	sessions: toTodaySessions(data.history)
});

/** The page's own history, as History's list takes it. */
export function toPastList(data: TodayPageData): HistoryListData {
	const { accountId, weightUnit, readAt, exercises, history } = data;
	const workouts = history.filter(({ sets }) => sets.length > 0);
	return {
		accountId,
		weightUnit,
		readAt,
		exercises,
		workouts,
		hasWorkouts: workouts.length > 0,
		doneExerciseIds: [],
		filterId: null
	};
}

/** `past` is null if there are no past workouts to list. */
export function openTodayScreen(
	storage: WorkoutStorage,
	data: TodayScreenData,
	past: HistoryListData | null,
	now: Date
): TodayScreen {
	const todayData = toTodayData(data);
	const today = openToday(storage, todayData, now);
	const { workouts } = openWorkouts(storage, todayData, now);
	const idInProgress = storage.readWorkout()?.session.id;
	const finished = past
		? listWorkouts(past, storage.readSessions(), storage).workouts.filter(
				({ id }) => id !== idInProgress
			)
		: [];
	const thisYear = localDate(now).slice(0, 4);

	return {
		...today,
		date: writeDay(localDate(now)),
		unit: data.weightUnit,
		workouts,
		preview: (dayKey) => previewWorkout(storage, data, today.setupForNewWorkouts.setup, dayKey),
		lastWeek: lastSevenDays(finished, lastSunday(now)),
		recent: finished.slice(0, RECENT_COUNT).map(({ id, dayName, date }) => {
			// The year is only needed to tell an old workout apart.
			const day = writeDay(date).replace(/^\S+ /, '');
			const year = date.slice(0, 4);
			return { id, dayName, date: year === thisYear ? day : `${day} ${year}` };
		})
	};
}

/** Such as "Saturday 2 January". */
const writeDay = (date: string) => formatDate(date).replace(/ \d{4}$/, '');

/** The last day of the week before this one, where weeks start on Monday. */
function lastSunday(now: Date): Date {
	const daysSinceSunday = ((now.getDay() + 6) % 7) + 1;
	// At noon, so that a day when the clocks change is still one day.
	return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysSinceSunday, 12);
}
