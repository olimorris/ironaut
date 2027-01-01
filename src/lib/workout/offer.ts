// What a finished workout can change in the setup: as a new workout if it was started empty, or else as
// an update of the workout it came from. See the ADR on saving a finished workout in docs/adr.

import type { WorkoutSet } from '#lib/history/index.ts';
import { addWorkout, setExercises, tidyList } from '#lib/setup/edit/index.ts';
import type { Day, ExerciseInDay, Setup } from '#lib/setup/index.ts';
import { findProgrammed } from './planned-exercises.ts';
import { UNPLANNED_WORKOUT_DAY } from './rotation.ts';
import type { PlannedExercise, WorkoutInProgress, WorkoutStorage } from './storage.ts';

/** What was done of one exercise, counting working sets only. */
export interface DoneExercise {
	/** Its planned place. In a workout from the setup, that's its index in the day plus 1. */
	position: number;
	exercise: string;
	listedSets: number;
	tickedSets: number;
	/** When the last of its ticked sets was done. */
	lastDoneAt?: string;
}

/** A finished workout that the person hasn't yet saved to their setup, or said no to. */
export interface WorkoutOffer {
	/** The session's ID. */
	id: string;
	date: string;
	/** When the workout started, to tell whether it's from before the person deleted their workouts. */
	startedAt: string;
	setupDay: string;
	/** The workout in the setup that it started with. One that was started empty has none. */
	day?: Day;
	/** In the order that they were on screen. */
	exercises: DoneExercise[];
	/** By exercise ID, so that the offer can be shown with nothing else on the device. */
	exerciseNames: Record<string, string>;
	/** What's typed for the new workout's name. */
	typedName?: string;
	/** The last save that was sent. The server may have stored it, even if no reply came. */
	sent?: SentSave;
}

export interface SentSave {
	/** The revision it was made from, so what it stored is the one after. */
	revision: number;
	workoutKey: string;
	day: Day;
}

/** One exercise of the updated workout. */
interface UpdatedExercise {
	position: number;
	exercise: string;
	sets: number;
	/** Where it was on screen. */
	order: number;
	/** The entry it had in the day. An added exercise has none. */
	before?: ExerciseInDay;
}

/** Returns undefined if there's nothing to offer. */
export function makeOffer(
	{ session, setup }: Pick<WorkoutInProgress, 'session' | 'setup'>,
	exercises: readonly PlannedExercise[],
	savedSets: readonly WorkoutSet[],
	knownExercises: readonly { id: string; name: string }[]
): WorkoutOffer | undefined {
	const saved = new Map(savedSets.map((set) => [set.id, set]));
	const done = exercises.map(({ position, exercise, sets }): DoneExercise => {
		const ticked = sets.flatMap(({ id }) => saved.get(id) ?? []).filter((set) => !set.isWarmup);
		const listed = sets.filter(({ id, type }) => !(saved.get(id)?.isWarmup ?? type === 'warmup'));
		const lastDoneAt = ticked
			.map(({ completedAt }) => completedAt)
			.sort()
			.at(-1);
		return {
			position,
			exercise,
			listedSets: listed.length,
			tickedSets: ticked.length,
			...(lastDoneAt !== undefined && { lastDoneAt })
		};
	});
	if (done.every(({ tickedSets }) => tickedSets === 0)) return undefined;

	const { days } = setup.programme;
	const day = Object.hasOwn(days, session.setupDay) ? days[session.setupDay] : undefined;
	if (!day && session.setupDay !== UNPLANNED_WORKOUT_DAY) return undefined;

	const ids = [...done, ...(day?.exercises ?? [])].map(({ exercise }) => exercise);
	const nameOf = (id: string) =>
		knownExercises.find((known) => known.id === id)?.name ?? 'Unknown exercise';
	const offer: WorkoutOffer = {
		id: session.id,
		date: session.date,
		startedAt: session.startedAt,
		setupDay: session.setupDay,
		...(day && { day }),
		exercises: done,
		exerciseNames: Object.fromEntries(ids.map((id) => [id, nameOf(id)]))
	};
	return day && describeChanges(offer).length === 0 ? undefined : offer;
}

/** The exercises of the updated workout, in order. */
function updatedExercises({ day, exercises }: WorkoutOffer): UpdatedExercise[] {
	const planned = day?.exercises ?? [];
	const kept = planned.flatMap((before, index) => {
		const position = index + 1;
		// There are several after a swap part way through.
		const atPlace = exercises.filter((done) => done.position === position);
		if (atPlace.length === 0) return [];

		const listed = atPlace.reduce((sum, done) => sum + done.listedSets, 0);
		const ticked = atPlace.reduce((sum, done) => sum + done.tickedSets, 0);
		const sets = listed < before.sets ? listed : Math.max(before.sets, ticked);
		// A workout can't have an exercise with no working sets.
		if (sets === 0) return [];

		// It can be the original, if the person swapped back to it.
		const lastDone = atPlace
			.filter((done) => done.tickedSets > 0)
			.sort((a, b) => a.lastDoneAt!.localeCompare(b.lastDoneAt!))
			.at(-1);
		const shownAs =
			lastDone ?? atPlace.find((done) => done.exercise === before.exercise) ?? atPlace[0];
		const exercise = lastDone?.exercise ?? before.exercise;
		return [{ position, exercise, sets, before, order: exercises.indexOf(shownAs) }];
	});
	const added = exercises.flatMap(({ position, exercise, tickedSets }, order) =>
		position > planned.length && tickedSets > 0
			? [{ position, exercise, sets: tickedSets, order }]
			: []
	);
	return [...kept, ...added].sort((a, b) => a.order - b.order);
}

/** What updating would change, a sentence each. Empty if nothing would. */
export function describeChanges(offer: WorkoutOffer): string[] {
	const before = offer.day?.exercises ?? [];
	const after = updatedExercises(offer);
	const nameOf = (id: string) => offer.exerciseNames[id] ?? 'Unknown exercise';
	/** Numbers an exercise that was in the workout more than once. */
	const nameAt = (index: number) => {
		const { exercise } = before[index];
		const isRepeated = before.filter((other) => other.exercise === exercise).length > 1;
		return isRepeated ? `${nameOf(exercise)} (number ${index + 1})` : nameOf(exercise);
	};
	const countSets = (count: number) => (count === 1 ? '1 set' : `${count} sets`);

	const changes: string[] = [];
	for (const updated of after) {
		const { exercise, sets, position } = updated;
		if (!updated.before) {
			changes.push(`Add ${nameOf(exercise)}, ${countSets(sets)}`);
			continue;
		}
		const isSwapped = exercise !== updated.before.exercise;
		if (isSwapped) changes.push(`Swap ${nameAt(position - 1)} for ${nameOf(exercise)}`);
		if (sets !== updated.before.sets) {
			const name = isSwapped ? nameOf(exercise) : nameAt(position - 1);
			changes.push(`${name}: ${countSets(sets)} instead of ${updated.before.sets}`);
		}
	}
	before.forEach((_, index) => {
		if (!after.some(({ position }) => position === index + 1)) {
			changes.push(`Remove ${nameAt(index)}`);
		}
	});

	const isReordered = after.some(
		({ position }, index) => index > 0 && position < after[index - 1].position
	);
	if (isReordered) {
		changes.push(`New order: ${after.map(({ exercise }) => nameOf(exercise)).join(', ')}`);
	}

	// Moving or removing an exercise can leave a superset in pieces.
	const labels = after.map((updated) => ({ superset: updated.before?.superset }));
	tidyList(labels);
	after.forEach((updated, index) => {
		if (updated.before?.superset !== undefined && labels[index].superset === undefined) {
			changes.push(`${nameOf(updated.exercise)} is no longer in a superset`);
		}
	});
	return changes;
}

/** The exercises of a new workout made from one that was started empty. */
export const newExercises = ({ exercises }: WorkoutOffer) =>
	exercises.filter(({ tickedSets }) => tickedSets > 0);

/** The setup's entry for an exercise that a workout gets, which isn't in a superset there. */
function addedEntry(setup: Setup, setupDay: string, exercise: string, sets: number): ExerciseInDay {
	const entry = { ...findProgrammed(setup, setupDay, exercise), sets };
	delete entry.superset;
	return entry;
}

/** Whether the workout that would be updated was changed or removed since this one started. */
export function isOutOfDate({ day, setupDay }: WorkoutOffer, current: Setup): boolean {
	const { days } = current.programme;
	return day !== undefined && !(Object.hasOwn(days, setupDay) && isSame(days[setupDay], day));
}

/** The current setup with the workout updated. Don't call it for one that's out of date. */
export function updateWorkout(
	offer: WorkoutOffer,
	current: Setup
): { setup: Setup; workoutKey: string } {
	const { setupDay } = offer;
	const entries = updatedExercises(offer).map(({ exercise, sets, before }): ExerciseInDay => {
		if (!before) return addedEntry(current, setupDay, exercise, sets);
		if (exercise === before.exercise) return { ...before, sets };
		// A note is about the exercise that was swapped out.
		const swapped = { ...before, exercise, sets };
		delete swapped.note;
		return swapped;
	});
	return { setup: setExercises(current, setupDay, entries), workoutKey: setupDay };
}

/** The current setup with a workout made from one that was started empty, last in the order. */
export function addAsWorkout(
	offer: WorkoutOffer,
	current: Setup,
	name: string,
	usedWorkoutKeys: ReadonlySet<string>
): { setup: Setup; workoutKey: string } {
	const { setup, workoutKey } = addWorkout(current, name, current, usedWorkoutKeys);
	const entries = newExercises(offer).map(({ exercise, tickedSets }) =>
		addedEntry(current, offer.setupDay, exercise, tickedSets)
	);
	return { setup: setExercises(setup, workoutKey, entries), workoutKey };
}

/** Whether two values from JSON are the same, whatever order their fields are in. */
export function isSame(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
	const keys = Object.keys(a);
	return (
		Array.isArray(a) === Array.isArray(b) &&
		keys.length === Object.keys(b).length &&
		keys.every(
			(key) => Object.hasOwn(b, key) && isSame(a[key as keyof typeof a], b[key as keyof typeof b])
		)
	);
}

/** An offer in the list on Workouts. */
export interface OfferSummary {
	id: string;
	title: string;
	detail: string;
}

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
	weekday: 'short',
	day: 'numeric',
	month: 'short',
	timeZone: 'UTC'
});

/** Every offer not answered yet, newest first. */
export function listOffers(storage: WorkoutStorage): OfferSummary[] {
	const idInProgress = storage.readWorkout()?.session.id;
	return storage
		.readOffers()
		.filter(({ id }) => id !== idInProgress)
		.sort((a, b) => b.date.localeCompare(a.date))
		.map(({ id, date, day }) => ({
			id,
			title: day ? `Update ${day.name}` : 'Save as a new workout',
			detail: `From your workout on ${DATE_FORMAT.format(new Date(date))}`
		}));
}
