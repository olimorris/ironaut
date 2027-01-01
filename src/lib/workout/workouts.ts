// What the Workouts page shows: every workout in the setup, and a preview of each.

import type { Setup } from '#lib/setup/index.ts';
import { fieldNumber } from '#lib/weight.ts';
import type { WorkoutData } from './active-workout.svelte.ts';
import { localDate } from './rotation.ts';
import type { WorkoutStorage } from './storage.ts';
import { equipmentFor, historyForTargets, targetFor } from './targets.ts';
import { openToday, pastSessions, type TodayData, type TodayView } from './today.ts';

export interface WorkoutCard {
	key: string;
	name: string;
	exerciseNames: string[];
	/** Such as "Yesterday". Null if it hasn't been done yet. */
	lastDone: string | null;
	/** Whether it's the next one in the rotation. */
	isNext: boolean;
}

export interface WorkoutsView extends Pick<
	TodayView,
	'dayInProgress' | 'setupForNewWorkouts' | 'isReceivedSetupBroken' | 'shortRest'
> {
	/** Those in the rotation first, in its order. */
	workouts: WorkoutCard[];
}

export interface ExercisePreview {
	name: string;
	sets: number;
	repRange: readonly [number, number];
	mainMuscles: readonly string[];
	/** In the person's unit. Null if a starting weight is needed. */
	target: { weight: number; reps: number } | null;
}

/** Works out the cards. It picks the setup and the next day just as Today does. */
export function openWorkouts(storage: WorkoutStorage, data: TodayData, now: Date): WorkoutsView {
	const today = openToday(storage, data, now);
	const { programme } = today.setupForNewWorkouts.setup;
	const idInProgress = storage.readWorkout()?.session.id;
	const lastDates = new Map(
		pastSessions(storage, data)
			.filter(({ id }) => id !== idInProgress)
			.map(({ setupDay, date }) => [setupDay, date])
	);
	const choices = new Map([today.nextDay, ...today.otherDays].map((day) => [day.key, day]));
	const inOrder = new Set([...programme.rotation, ...Object.keys(programme.days)]);

	return {
		dayInProgress: today.dayInProgress,
		setupForNewWorkouts: today.setupForNewWorkouts,
		isReceivedSetupBroken: today.isReceivedSetupBroken,
		shortRest: today.shortRest,
		workouts: [...inOrder].map((key) => {
			const date = lastDates.get(key);
			return {
				...choices.get(key)!,
				lastDone: date === undefined ? null : describeDaysSince(date, localDate(now)),
				isNext: key === today.nextDay.key
			};
		})
	};
}

/** How long ago a date such as '2026-12-31' was, counted in calendar days. */
function describeDaysSince(date: string, today: string): string {
	const days = Math.round((Date.parse(today) - Date.parse(date)) / (24 * 60 * 60 * 1000));
	// A date can be ahead of today after travelling west.
	if (days <= 0) return 'Today';
	return days === 1 ? 'Yesterday' : `${days} days ago`;
}

/** The exercises of one workout, with the targets it would have if it were started now. */
export function previewWorkout(
	storage: WorkoutStorage,
	data: WorkoutData,
	setup: Setup,
	dayKey: string
): ExercisePreview[] {
	const history = historyForTargets(data, storage.readSessions());
	return setup.programme.days[dayKey].exercises.map((exercise, index) => {
		const equipment = equipmentFor(exercise.exercise, data, history);
		const target = targetFor(exercise, index + 1, setup.progression, equipment, history);
		const known = data.exercises.find(({ id }) => id === exercise.exercise);
		return {
			name: known?.name ?? 'Unknown exercise',
			sets: exercise.sets,
			repRange: exercise.repRange,
			mainMuscles: known?.mainMuscles ?? [],
			target: target && {
				weight: fieldNumber(target.weightKg, data.weightUnit),
				reps: target.aimReps
			}
		};
	});
}
