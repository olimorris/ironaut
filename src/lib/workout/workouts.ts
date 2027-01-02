// What the Workouts page shows: every workout in the setup, and a preview of each.

import { DEFAULT_BAR_KG, platesPerSide, weightsOf, type Equipment } from '#lib/equipment/index.ts';
import type { EquipmentType } from '#lib/exercises/index.ts';
import type { WorkoutSet } from '#lib/history/index.ts';
import { findSupersetPlaces } from '#lib/setup/edit/index.ts';
import type { ExerciseInDay, Setup } from '#lib/setup/index.ts';
import { fieldNumber, type WeightUnit } from '#lib/weight.ts';
import type { WorkoutData } from './active-workout.svelte.ts';
import { formatCountdown } from './components/countdown.ts';
import type { Load } from './components/types.ts';
import { findLastSets } from './last-results.ts';
import { listOffers, type OfferSummary } from './offer.ts';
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
	/** Finished workouts that can still be saved to the setup. */
	offers: OfferSummary[];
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
	/** What to draw for the target's weight. Null when there's no load to draw or describe. */
	load: Load | null;
	/** What was done last time on the same equipment. Null if it hasn't been done on it. */
	lastResult: LastResult | null;
	note?: string;
	restSeconds?: ExerciseInDay['restSeconds'];
	superset: SupersetPlace | null;
}

/** The heaviest weight of one workout's working sets, with the reps of every set at it. */
export interface LastResult {
	/** In the person's unit. */
	weight: number;
	reps: number[];
}

/** Where an exercise is in its superset. */
export interface SupersetPlace {
	/** The other exercises in it, in order. */
	partnerNames: string[];
	isFirst: boolean;
	isLast: boolean;
}

export function findSupersetPlace(
	exercises: readonly Pick<ExerciseInDay, 'superset'>[],
	index: number,
	nameOf: (index: number) => string
): SupersetPlace | null {
	const places = findSupersetPlaces(exercises, index);
	if (!places) return null;
	return {
		partnerNames: places.filter((place) => place !== index).map(nameOf),
		isFirst: places[0] === index,
		isLast: places.at(-1) === index
	};
}

const listNames = new Intl.ListFormat('en-GB');

/** Such as "Superset with Dip and Push-Up". */
export const labelSuperset = ({ partnerNames }: SupersetPlace) =>
	`Superset with ${listNames.format(partnerNames)}`;

/** Such as "Rest 1:30". */
export function describeRestTime(restSeconds: NonNullable<ExerciseInDay['restSeconds']>): string {
	if (Array.isArray(restSeconds)) {
		return `Rest by set: ${restSeconds.map(formatCountdown).join(', ')}`;
	}
	return restSeconds === 0 ? 'No rest' : `Rest ${formatCountdown(restSeconds)}`;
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
		offers: listOffers(storage),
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
	const { exercises } = setup.programme.days[dayKey];
	const findExercise = (exerciseId: string) => data.exercises.find(({ id }) => id === exerciseId);
	const nameOf = (exerciseId: string) => findExercise(exerciseId)?.name ?? 'Unknown exercise';
	/** Numbers an exercise that's in the workout more than once, to tell which one is meant. */
	const nameInWorkout = (index: number) => {
		const { exercise } = exercises[index];
		const isRepeated = exercises.filter((other) => other.exercise === exercise).length > 1;
		return isRepeated ? `${nameOf(exercise)} (number ${index + 1})` : nameOf(exercise);
	};
	return exercises.map((exercise, index) => {
		const equipment = equipmentFor(exercise.exercise, data, history);
		const target = targetFor(exercise, index + 1, setup.progression, equipment, history);
		return {
			name: nameOf(exercise.exercise),
			sets: exercise.sets,
			repRange: exercise.repRange,
			mainMuscles: findExercise(exercise.exercise)?.mainMuscles ?? [],
			target: target && {
				weight: fieldNumber(target.weightKg, data.weightUnit),
				reps: target.aimReps
			},
			load: toTargetLoad(
				data.equipment.find(({ id }) => id === equipment.id),
				findExercise(exercise.exercise)?.equipment,
				target?.weightKg ?? null,
				data.platesKg
			),
			lastResult: toLastResult(
				findLastSets(history, exercise.exercise, equipment.id).working,
				data.weightUnit
			),
			note: exercise.note,
			restSeconds: exercise.restSeconds,
			superset: findSupersetPlace(exercises, index, nameInWorkout)
		};
	});
}

/**
 * A bodyweight exercise has its load without a target. Any other exercise needs one, and a piece of
 * equipment to load it on.
 */
function toTargetLoad(
	piece: Equipment | undefined,
	exerciseType: EquipmentType | undefined,
	weightKg: number | null,
	platesKg: readonly number[]
): Load | null {
	// Nobody needs equipment of their own for bodyweight, so the exercise says what it is.
	const type = piece?.type ?? exerciseType;
	if (type === 'bodyweight') return { equipment: type, weightKg: weightKg ?? 0 };
	if (!piece || weightKg === null) return null;

	if (piece.type !== 'barbell') {
		return { equipment: piece.type, weightKg, weightsKg: weightsOf(piece) };
	}
	const barKg = piece.barKg ?? DEFAULT_BAR_KG;
	const plates = platesPerSide({ weightKg, barKg, platesKg });
	return { equipment: piece.type, weightKg, platesPerSide: plates };
}

function toLastResult(sets: readonly WorkoutSet[], unit: WeightUnit): LastResult | null {
	if (sets.length === 0) return null;
	const heaviestKg = Math.max(...sets.map(({ weightKg }) => weightKg));
	return {
		weight: fieldNumber(heaviestKg, unit),
		reps: sets.filter(({ weightKg }) => weightKg === heaviestKg).map(({ fullReps }) => fullReps)
	};
}
