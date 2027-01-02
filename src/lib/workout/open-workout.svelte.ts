// A workout whose sets can be done in any order: every exercise and set in it, and each change to
// them. `ActiveWorkout` is for a workout that's done one set at a time.

import { MAX_WEIGHT_KG, nextWeightDown, nextWeightUp, weightsOf } from '#lib/equipment/index.ts';
import { readWorkoutSet, type SessionWithSets, type WorkoutSet } from '#lib/history/index.ts';
import { parseNumber } from '#lib/ui/number.ts';
import { fillMessage } from '#lib/voice/index.ts';
import { workOutWarmupSets } from '#lib/warmups/index.ts';
import { fieldNumber } from '#lib/weight.ts';
import type { WorkoutData } from './active-workout.svelte.ts';
import type { EquipmentInUse } from './equipment.ts';
import { summarizeWorkout, type FinishSummary } from './finish-summary.ts';
import { findLastSets } from './last-results.ts';
import { makeOffer } from './offer.ts';
import {
	addSetsTo,
	exercisesWithSavedSets,
	findProgrammed,
	newWorkingSet,
	planExercise,
	savedFieldsOfType,
	typeOfSavedSet,
	warmupStepsOf
} from './planned-exercises.ts';
import { dayNameOf } from './progress.ts';
import { findRests, restStartedByHandSeconds, type Rests } from './rests.ts';
import { describeSetProblem, readTypedWeight, weightProblem } from './set-fields.ts';
import type {
	PlannedExercise,
	PlannedSet,
	Rest,
	SetType,
	SetValues,
	WorkoutInProgress,
	WorkoutStorage
} from './storage.ts';
import { equipmentFor, historyForTargets, targetFor } from './targets.ts';

/** What a set's fields show. Weights are in the person's unit, and a null is a blank field. */
export interface SetFields {
	weight: number | null;
	fullReps: number | null;
	partialReps: number | null;
	restPauseReps: number | null;
}

export interface OpenSet extends SetFields {
	id: string;
	type: SetType;
	isDone: boolean;
	/** The exercise's, unless the set was done on something else before that was picked. */
	equipmentId: string;
	/** `weight` in exact kg, for working out what goes on the bar. */
	weightKg: number | null;
	/** The next lighter weight of this set's equipment, in the person's unit. Null if there's none. */
	nextWeightDown: number | null;
	/** The next heavier one. With no weight entered it's the target, if there is one. */
	nextWeightUp: number | null;
	/** The matching set from last time on this equipment, with the weight in the person's unit. */
	lastResult: { weight: number; reps: number } | null;
	/** How long the rest after it is. Null if no rest follows it. */
	restSeconds: number | null;
}

export interface OpenExercise {
	/** Names the exercise in calls to `OpenWorkout`. A swap changes it. */
	key: string;
	/** Its place in the workout, from 1. Places can have gaps, and two exercises share one after a swap. */
	position: number;
	/** The first place in its superset. Null if it isn't in one. */
	supersetPosition: number | null;
	exerciseId: string;
	name: string;
	repRange: readonly [number, number];
	equipmentId: string;
	/** Null when the person has no equipment of the exercise's type, and hasn't picked any. */
	equipmentName: string | null;
	/** From the setup's entry for this exercise. A swapped-in exercise has none. */
	note: string | null;
	/** Null if there's no history to work it out from, and no starting weight has been given. */
	target: { weight: number; reps: number } | null;
	/** What the setup says about the rule behind the target, if it has something to say. */
	flagMessage: string | null;
	/** What's typed for a starting weight that isn't given yet. */
	typedStartingWeight: string;
	sets: OpenSet[];
	/** Warm-ups included. Removing the exercise takes these out of history, so ask first if there are any. */
	doneSetCount: number;
	/** Warm-ups left out. */
	workingSetCount: number;
}

/** What an exercise's sets start from, until something is entered for them. */
interface ExerciseBasis {
	equipment: EquipmentInUse;
	target: { weightKg: number; aimReps: number; flag?: string } | null;
	workingValues: SetValues;
	/** By step of the warm-up. */
	warmupValues: SetValues[];
}

export const exerciseKey = (position: number, exerciseId: string) => `${position} ${exerciseId}`;

const keyOf = ({ position, exercise }: PlannedExercise) => exerciseKey(position, exercise);

const startingWeightKey = (exerciseId: string, equipmentId: string) =>
	`${exerciseId} ${equipmentId}`;

const valuesOfSaved = ({
	weightKg,
	fullReps,
	partialReps,
	restPauseReps
}: WorkoutSet): SetValues => ({ weightKg, fullReps, partialReps, restPauseReps });

const isSameValues = (a: SetValues, b: SetValues) =>
	a.weightKg === b.weightKg &&
	a.fullReps === b.fullReps &&
	a.partialReps === b.partialReps &&
	a.restPauseReps === b.restPauseReps;

/** What's unreadable counts as blank. */
const blankIfUnreadable = (value: number | null) => (Number.isNaN(value) ? null : value);

/** A set that's left to do on other equipment or as another exercise, so what was entered is cleared. */
const withNothingEntered = ({ id, type, warmupStep, undoneAt }: PlannedSet): PlannedSet => ({
	id,
	type,
	warmupStep,
	undoneAt
});

export class OpenWorkout {
	readonly #storage: WorkoutStorage;
	readonly #data: WorkoutData;
	readonly #sendWaitingSets: () => void;

	#workout: WorkoutInProgress = $state.raw()!;
	/** Every set that's done, in the order they were done. */
	#savedSets: readonly WorkoutSet[] = $state.raw([]);
	#undoneSetIds: readonly string[] = [];
	/** Sessions before this one, with those that are only on the device, oldest first. */
	#pastSessions: readonly SessionWithSets[] = $state.raw([]);

	#isFinished = $state(false);
	#isCancelled = $state(false);
	/** See `summary`. */
	#summary = $state.raw<FinishSummary | null>();
	/** Why the last change wasn't saved. */
	problem = $state<string | null>(null);
	unsentSetCount = $state(0);

	readonly #planned = $derived.by(() => exercisesWithSavedSets(this.#workout, this.#savedSets));

	/** In the order on screen, each with its sets in the order planned. */
	readonly exercises: OpenExercise[] = $derived.by(() => {
		const rests = findRests(
			this.#workout.setup,
			this.#planned,
			(set) => this.#typeOf(set) === 'warmup'
		);
		return this.#planned.map((exercise) => this.#describe(exercise, rests));
	});

	constructor(
		storage: WorkoutStorage,
		workout: WorkoutInProgress,
		data: WorkoutData,
		sendWaitingSets: () => void
	) {
		this.#storage = storage;
		this.#data = data;
		this.#sendWaitingSets = sendWaitingSets;
		this.#workout = workout;
		this.#readSavedSets();
	}

	/** True once the person has ended it, here or in another tab. Nothing can be changed then. */
	get isFinished(): boolean {
		return this.#isFinished;
	}

	/** Whether it was cancelled here. In another tab it's only known to have ended. */
	get isCancelled(): boolean {
		return this.#isCancelled;
	}

	/**
	 * What the Finish screen says, as it was when the workout finished. Undefined until then, and null if
	 * no working set was done.
	 */
	get summary(): FinishSummary | null | undefined {
		return this.#summary;
	}

	/** When the workout started, as from `Date.now()`. */
	get startedAt(): number {
		return Date.parse(this.#workout.session.startedAt);
	}

	/** The set that was ticked most recently, of those still done. Null if none is. */
	get lastDoneSetId(): string | null {
		return this.#savedSets.at(-1)?.id ?? null;
	}

	/** How long a rest started by hand lasts. */
	get restByHandSeconds(): number {
		return restStartedByHandSeconds(this.#workout.setup);
	}

	/** The last rest, which may be over. Null once it's skipped, or the tick that started it is gone. */
	get rest(): Rest | null {
		const { rest } = this.#workout;
		if (!rest) return null;
		const isTickTakenBack = rest.afterSetId !== undefined && !this.#findSaved(rest.afterSetId);
		return isTickTakenBack ? null : rest;
	}

	/** Starts a rest by hand, in place of any other. */
	startRest() {
		if (this.isFinished) return;
		this.#keep({
			rest: {
				startedAt: this.#now().getTime(),
				lengthSeconds: this.restByHandSeconds
			}
		});
	}

	/** Makes the rest longer, or shorter if `seconds` is negative. */
	changeRestLength(seconds: number) {
		const { rest } = this;
		if (this.isFinished || !rest) return;
		const lengthSeconds = Math.max(rest.lengthSeconds + seconds, 0);
		this.#keep({ rest: { ...rest, lengthSeconds } });
	}

	/** Skips a rest, or dismisses one that's over. */
	endRest() {
		if (this.isFinished) return;
		this.#keep({ rest: undefined });
	}

	/** Set once it's finished, if it can be saved to the setup. */
	get offerId(): string | undefined {
		const { id } = this.#workout.session;
		return this.#storage.readOffers().find((offer) => offer.id === id)?.id;
	}

	/** The name of the day, or of an unplanned workout. */
	get dayName(): string {
		return dayNameOf(this.#workout);
	}

	/**
	 * Keeps what's entered for a set. For a done set, values that can be saved are sent as an edit, so
	 * call this when the person leaves the field, not at each key. Until they can be saved, they're kept
	 * beside the last ones that were.
	 */
	enter(setId: string, change: Partial<SetFields>) {
		const found = this.#find(setId);
		if (!found) return;
		const { exercise, planned, saved } = found;
		const basis = this.#basisOf(exercise);
		const shown = this.#valuesOf(planned, basis);
		// After an undo, a set can be on other equipment than its exercise.
		const equipmentId = saved?.equipment ?? planned.equipmentId ?? basis.equipment.id;
		const changed = this.#readFields(change, [
			...(shown.weightKg === null ? [] : [shown.weightKg]),
			...this.#weightsKgOf(equipmentId),
			...(basis.target ? [basis.target.weightKg] : []),
			...basis.equipment.weightsKg
		]);

		this.problem = null;
		const values = { ...shown, ...changed };
		if (saved && !isSameValues(values, valuesOfSaved(saved))) {
			this.#editSavedSet(saved, values);
		}
		// A done set is kept whole, so that what's shown doesn't depend on what the saved set had before.
		const entered = saved ? values : { ...planned.entered, ...changed };
		this.#keep({ exercises: this.#exercisesWith({ ...planned, entered }) });
		if (saved) this.#sendWaitingSets();
	}

	setType(setId: string, type: SetType) {
		const found = this.#find(setId);
		if (!found) return;
		const { planned, saved } = found;
		this.problem = null;
		if (saved) {
			if (typeOfSavedSet(saved) === type) return;
			if (!this.#editSavedSet(saved, savedFieldsOfType(type))) return;
		}
		this.#keep({ exercises: this.#exercisesWith({ ...planned, type }) });
		if (saved) this.#sendWaitingSets();
	}

	/** Fills a set that isn't done with the weight and reps done last time. */
	useLastResult(setId: string) {
		const found = this.#find(setId);
		if (!found || found.saved) return;
		const { exercise, planned } = found;
		const equipmentId = planned.equipmentId ?? this.#basisOf(exercise).equipment.id;
		const last = this.#lastSetFor(exercise, planned, equipmentId);
		if (!last) return;
		const { weightKg, fullReps } = last;
		this.problem = null;
		this.#keep({
			exercises: this.#exercisesWith({
				...planned,
				entered: { ...planned.entered, weightKg, fullReps }
			})
		});
	}

	/** Keeps what's typed for a starting weight, so that a reload doesn't lose it. */
	typeStartingWeight(exerciseKey: string, text: string) {
		const exercise = this.#findExercise(exerciseKey);
		if (!exercise) return;
		const key = startingWeightKey(exercise.exercise, this.#basisOf(exercise).equipment.id);
		this.problem = null;
		this.#keep({
			typedStartingWeights: { ...this.#workout.typedStartingWeights, [key]: text }
		});
	}

	/**
	 * Uses what's typed as the weight to start an exercise at. Returns false if it isn't a weight, and
	 * `problem` says so.
	 */
	giveStartingWeight(exerciseKey: string): boolean {
		const exercise = this.#findExercise(exerciseKey);
		if (!exercise) return false;
		const { equipment } = this.#basisOf(exercise);
		const key = startingWeightKey(exercise.exercise, equipment.id);
		const typed = parseNumber(this.#workout.typedStartingWeights?.[key] ?? '');
		const weightKg = readTypedWeight(typed, equipment.weightsKg, this.#data.weightUnit);
		// Also false for NaN, which is what unreadable text comes to.
		if (!(weightKg !== null && weightKg >= 0 && weightKg <= MAX_WEIGHT_KG)) {
			this.problem = weightProblem(this.#data.weightUnit);
			return false;
		}
		this.problem = null;
		this.#keep({
			startingWeightsKg: { ...this.#workout.startingWeightsKg, [key]: weightKg }
		});
		return true;
	}

	/** Saves the set on the device, then sends it. */
	markDone(setId: string) {
		const found = this.#find(setId);
		if (!found || found.saved) return;
		const { exercise, planned } = found;
		const basis = this.#basisOf(exercise);
		const values = this.#valuesOf(planned, basis);
		const now = this.#now();
		const restSeconds = this.exercises
			.flatMap(({ sets }) => sets)
			.find(({ id }) => id === setId)?.restSeconds;
		// Ticking any set ends the rest before it.
		const rest = restSeconds
			? { startedAt: now.getTime(), lengthSeconds: restSeconds, afterSetId: setId }
			: undefined;

		const checked = this.#readDoneSet(exercise, planned, basis, now);
		if ('problem' in checked) {
			this.problem = describeSetProblem(checked.problem.field, this.#data.weightUnit);
			return;
		}

		const exercises = this.#exercisesWith({ ...planned, entered: values });
		const isSaved = this.#tryToSave('save the set', 'press Done again', () =>
			this.#saveDoneSet(planned, checked.value, now)
		);
		if (!isSaved) return;
		this.#readSavedSets();
		this.#keep({ exercises, rest });
		this.#sendWaitingSets();
	}

	/**
	 * Saves every set that isn't done, with what it shows, and then finishes. No rest starts. Returns
	 * null once that's done. Otherwise it says why not, and which set if one can't be saved, in which
	 * case none is.
	 */
	completeSets(): { problem: string; setId?: string } | null {
		if (this.isFinished) return null;
		const firstTime = this.#now().getTime();
		const toSave: { planned: PlannedSet; set: WorkoutSet; completedAt: Date }[] = [];
		for (const exercise of this.#planned) {
			const basis = this.#basisOf(exercise);
			for (const planned of exercise.sets) {
				if (this.#findSaved(planned.id)) continue;
				// A millisecond apart, so that they stay in order.
				// eslint-disable-next-line svelte/prefer-svelte-reactivity -- it's only read once
				const completedAt = new Date(firstTime + toSave.length);
				const checked = this.#readDoneSet(exercise, planned, basis, completedAt);
				if ('problem' in checked) {
					const problem = describeSetProblem(checked.problem.field, this.#data.weightUnit);
					return { problem, setId: planned.id };
				}
				toSave.push({ planned, set: checked.value, completedAt });
			}
		}

		// A rest whose tick was taken back would come back once that set is done again.
		if (!this.rest) this.#keep({ rest: undefined });
		const isSaved = this.#tryToSave('save the sets', 'press Complete sets again', () => {
			for (const { planned, set, completedAt } of toSave) {
				this.#saveDoneSet(planned, set, completedAt);
			}
		});
		this.#readSavedSets();
		if (!isSaved) {
			this.#sendWaitingSets();
			return { problem: this.problem! };
		}
		this.finish();
		return null;
	}

	/** Takes back any done set. It keeps its values, and can be done again. */
	undo(setId: string) {
		const found = this.#find(setId);
		if (!found?.saved) return;
		const { planned, saved } = found;
		const now = this.#now();
		const exercises = this.#exercisesWith({
			...planned,
			type: typeOfSavedSet(saved),
			entered: valuesOfSaved(saved),
			undoneAt: now.toISOString(),
			equipmentId: saved.equipment
		});
		const isSaved = this.#tryToSave('undo the set', 'press Undo again', () =>
			this.#storage.undoSet(saved, now)
		);
		if (!isSaved) return;
		this.#keep({ exercises });
		this.#readSavedSets();
		this.#sendWaitingSets();
	}

	/** Adds a working set after the exercise's others. */
	addSet(exerciseKey: string) {
		const exercise = this.#findExercise(exerciseKey);
		if (!exercise) return;
		this.problem = null;
		this.#keepExercise({
			...exercise,
			sets: [...exercise.sets, newWorkingSet(exercise.programmed)]
		});
	}

	/** Also takes it out of history if it's done. */
	removeSet(setId: string) {
		const found = this.#find(setId);
		if (!found) return;
		const { exercise, saved } = found;
		if (!this.#removeSavedSets(saved ? [saved] : [])) return;
		this.#keepExercise({ ...exercise, sets: exercise.sets.filter(({ id }) => id !== setId) });
		this.#readSavedSets();
		if (saved) this.#sendWaitingSets();
	}

	/** Adds an exercise after every place used so far. */
	addExercise(exerciseId: string) {
		if (this.isFinished) return;
		const { setup, session, highestPositionUsed = 0 } = this.#workout;
		const position = Math.max(highestPositionUsed, ...this.#planned.map((it) => it.position)) + 1;
		const programmed = findProgrammed(setup, session.setupDay, exerciseId);
		this.problem = null;
		this.#keep({
			exercises: [...this.#planned, planExercise(setup, programmed, position)],
			highestPositionUsed: position
		});
	}

	/** Also takes its done sets out of history. The other exercises keep their places. */
	removeExercise(exerciseKey: string) {
		const exercise = this.#findExercise(exerciseKey);
		if (!exercise) return;
		const doneSets = this.#doneSetsOf(exercise);
		const exercises = this.#planned.filter((other) => other !== exercise);
		if (this.#removeSavedSets(doneSets)) this.#keep({ exercises });
		this.#readSavedSets();
		if (doneSets.length > 0) this.#sendWaitingSets();
	}

	/** Replaces an exercise for the sets that are left. Those done stay as the exercise they were. */
	swapExercise(exerciseKey: string, exerciseId: string) {
		const replaced = this.#findExercise(exerciseKey);
		if (!replaced || replaced.exercise === exerciseId) return;
		const isDone = ({ id }: PlannedSet) => this.#findSaved(id) !== undefined;
		const doneSets = replaced.sets.filter(isDone);
		const setsLeft = replaced.sets.filter((set) => !isDone(set));
		const { position, programmed } = replaced;
		const swappedIn = {
			position,
			exercise: exerciseId,
			programmed,
			sets: setsLeft.map(withNothingEntered)
		};
		// After swapping back, its sets join those already there.
		const isThere = this.#planned.some(
			(other) => other.position === position && other.exercise === exerciseId
		);
		const exercises = this.#planned.flatMap((exercise) => {
			if (exercise !== replaced) return exercise;
			const done = doneSets.length > 0 ? [{ ...exercise, sets: doneSets }] : [];
			return isThere ? done : [...done, swappedIn];
		});
		this.problem = null;
		this.#keep({ exercises: isThere ? addSetsTo(exercises, swappedIn) : exercises });
	}

	/** Moves an exercise one up (-1) or down (1) on the screen. Its place, and so its target, stays. */
	moveExercise(exerciseKey: string, step: -1 | 1) {
		const exercise = this.#findExercise(exerciseKey);
		if (!exercise) return;
		const from = this.#planned.indexOf(exercise);
		const to = from + step;
		if (to < 0 || to >= this.#planned.length) return;
		this.problem = null;
		this.#keep({ exercises: this.#planned.toSpliced(from, 1).toSpliced(to, 0, exercise) });
	}

	/** Uses this equipment for the sets that are left. What was entered for other equipment is cleared. */
	useEquipment(exerciseKey: string, equipmentId: string) {
		const exercise = this.#findExercise(exerciseKey);
		if (!exercise) return;
		const { equipment } = this.#basisOf(exercise);
		const isOnIt = (set: PlannedSet) => (set.equipmentId ?? equipment.id) === equipmentId;
		const isDone = (set: PlannedSet) => this.#findSaved(set.id) !== undefined;
		this.problem = null;
		this.#keepExercise({
			...exercise,
			equipmentId,
			sets: exercise.sets.map((set) => (isDone(set) || isOnIt(set) ? set : withNothingEntered(set)))
		});
	}

	/** Ends the workout. Every done set is kept, and the rest are left out. */
	finish() {
		const { exercises } = this.#data;
		const offer = makeOffer(this.#workout, this.#planned, this.#savedSets, exercises);
		this.#storage.endWorkout(offer);
		this.#isFinished = true;
		this.#summarizeIfFinished();
		this.#sendWaitingSets();
	}

	/** Deletes every done set and ends the workout. Returns false if the device can't save that. */
	cancel(): boolean {
		if (this.isFinished) return true;
		const isSaved = this.#tryToSave('cancel the workout', 'try again', () =>
			this.#storage.cancelWorkout(this.#now())
		);
		if (!isSaved) return false;
		this.#isCancelled = true;
		this.refresh();
		this.#sendWaitingSets();
		return true;
	}

	/** Resolves once what has been done so far is on the device. See `WorkoutStorage`. */
	savedOrWaitingForServer(): Promise<void> {
		return this.#storage.savedOrWaitingForServer();
	}

	/** Reads the device again, because a set was confirmed or another tab changed the workout. */
	refresh() {
		const stored = this.#storage.readWorkout();
		if (stored?.session.id === this.#workout.session.id) this.#workout = stored;
		else this.#isFinished = true;
		this.#readSavedSets();
		this.#summarizeIfFinished();
	}

	/** Only the first time, because the device's copy of the workout can be removed later. */
	#summarizeIfFinished() {
		if (!this.isFinished || this.#summary !== undefined) return;
		const done = this.#planned.map(({ position, programmed, sets }) => ({
			position,
			programmed,
			sets: sets.flatMap(({ id }) => this.#findSaved(id) ?? [])
		}));
		const { id } = this.#workout.session;
		this.#summary = summarizeWorkout(
			{ ...this.#workout, dayName: this.dayName },
			done,
			historyForTargets(this.#data, this.#storage.readSessions()),
			this.#data,
			this.#storage.readOffers().find((offer) => offer.id === id)
		);
	}

	#describe(exercise: PlannedExercise, rests: Rests): OpenExercise {
		const basis = this.#basisOf(exercise);
		const { equipment, target } = basis;
		const sets = exercise.sets.map((planned): OpenSet => {
			const { weightKg, ...reps } = this.#valuesOf(planned, basis);
			const saved = this.#findSaved(planned.id);
			const equipmentId = saved?.equipment ?? planned.equipmentId ?? equipment.id;
			const last = this.#lastSetFor(exercise, planned, equipmentId);
			return {
				id: planned.id,
				type: this.#typeOf(planned),
				isDone: saved !== undefined,
				equipmentId,
				...this.#nextWeights(weightKg, equipmentId, target?.weightKg ?? null),
				lastResult: last ? { weight: this.#inUnit(last.weightKg), reps: last.fullReps } : null,
				restSeconds: rests.secondsAfterSet.get(planned.id) ?? null,
				weight: weightKg === null ? null : this.#inUnit(weightKg),
				weightKg,
				...reps
			};
		});
		const name =
			this.#data.exercises.find(({ id }) => id === exercise.exercise)?.name ?? 'Unknown exercise';
		const { programmed } = exercise;
		const key = startingWeightKey(exercise.exercise, equipment.id);
		return {
			key: keyOf(exercise),
			position: exercise.position,
			supersetPosition: rests.supersetAtPosition.get(exercise.position) ?? null,
			exerciseId: exercise.exercise,
			name,
			repRange: exercise.programmed.repRange,
			equipmentId: equipment.id,
			equipmentName: this.#data.equipment.find(({ id }) => id === equipment.id)?.name ?? null,
			note: programmed.exercise === exercise.exercise ? (programmed.note ?? null) : null,
			target: target && { weight: this.#inUnit(target.weightKg), reps: target.aimReps },
			flagMessage: target && this.#flagMessage(target, name),
			typedStartingWeight: this.#workout.typedStartingWeights?.[key] ?? '',
			sets,
			doneSetCount: sets.filter(({ isDone }) => isDone).length,
			workingSetCount: sets.filter(({ type }) => type !== 'warmup').length
		};
	}

	#weightsKgOf(equipmentId: string): number[] {
		const piece = this.#data.equipment.find(({ id }) => id === equipmentId);
		return piece ? weightsOf(piece) : [];
	}

	#nextWeights(
		weightKg: number | null,
		equipmentId: string,
		targetKg: number | null
	): Pick<OpenSet, 'nextWeightDown' | 'nextWeightUp'> {
		const inUnitOrNull = (kg: number | undefined) => (kg === undefined ? null : this.#inUnit(kg));
		if (weightKg === null) {
			return { nextWeightDown: null, nextWeightUp: inUnitOrNull(targetKg ?? undefined) };
		}
		// One that reads the same as this weight isn't a step. A field shows a rounded number, so
		// pressing towards it would change nothing on screen.
		const shown = this.#inUnit(weightKg);
		const others = this.#weightsKgOf(equipmentId).filter((kg) => this.#inUnit(kg) !== shown);
		return {
			nextWeightDown: inUnitOrNull(nextWeightDown(weightKg, others)),
			nextWeightUp: inUnitOrNull(nextWeightUp(weightKg, others))
		};
	}

	#flagMessage(
		{ flag, weightKg, aimReps }: NonNullable<ExerciseBasis['target']>,
		exercise: string
	): string | null {
		const { voice } = this.#workout.setup;
		// `hasOwn`, so a name such as "constructor" doesn't find an inherited property.
		if (flag === undefined || !Object.hasOwn(voice, flag)) return null;
		return fillMessage(voice[flag], { weightKg, aimReps, exercise }, this.#data.weightUnit);
	}

	/** The set from last time that lines up with this one: warm-ups with warm-ups, in order. */
	#lastSetFor(
		exercise: PlannedExercise,
		planned: PlannedSet,
		equipmentId: string
	): WorkoutSet | undefined {
		const isWarmup = (set: PlannedSet) => this.#typeOf(set) === 'warmup';
		const sameKind = exercise.sets.filter((set) => isWarmup(set) === isWarmup(planned));
		const index = sameKind.findIndex(({ id }) => id === planned.id);
		const last = findLastSets(this.#pastSessions, exercise.exercise, equipmentId);
		return (isWarmup(planned) ? last.warmups : last.working)[index];
	}

	#basisOf(exercise: PlannedExercise): ExerciseBasis {
		const { setup, session } = this.#workout;
		const { programmed } = exercise;
		const doneSets = this.#doneSetsOf(exercise);
		// Its own done sets count, so it stays on the equipment it was started with.
		const equipment = equipmentFor(
			exercise.exercise,
			this.#data,
			[...this.#pastSessions, { ...session, sets: doneSets }],
			exercise.equipmentId
		);
		const givenKg =
			this.#workout.startingWeightsKg[startingWeightKey(exercise.exercise, equipment.id)];
		const target =
			givenKg !== undefined
				? { weightKg: givenKg, aimReps: programmed.repRange[0] }
				: targetFor(
						{ ...programmed, exercise: exercise.exercise },
						exercise.position,
						setup.progression,
						equipment,
						this.#pastSessions
					);
		const noExtraReps = { partialReps: 0, restPauseReps: 0 };
		const workingValues = {
			weightKg: target?.weightKg ?? null,
			fullReps: target?.aimReps ?? programmed.repRange[0],
			...noExtraReps
		};

		const firstWorkingSet = exercise.sets.find((set) => this.#typeOf(set) !== 'warmup');
		const firstWorkingKg =
			firstWorkingSet && this.#withEntered(firstWorkingSet, workingValues).weightKg;
		const warmupForKg = target?.weightKg ?? firstWorkingKg ?? null;
		const warmupSets =
			warmupForKg === null
				? []
				: workOutWarmupSets(programmed, setup.warmups, warmupForKg, equipment.weightsKg);
		const warmupValues = warmupStepsOf(setup, programmed).map(({ reps }, step) => ({
			weightKg: warmupSets[step]?.weight ?? null,
			fullReps: reps,
			...noExtraReps
		}));
		return { equipment, target, workingValues, warmupValues };
	}

	/** The set as it would be saved if it were done now, or what's wrong with it. */
	#readDoneSet(
		exercise: PlannedExercise,
		planned: PlannedSet,
		basis: ExerciseBasis,
		completedAt: Date
	) {
		// A set that this refuses would be refused by the server every time it was sent.
		return readWorkoutSet({
			id: planned.id,
			sessionId: this.#workout.session.id,
			exercise: exercise.exercise,
			equipment: planned.equipmentId ?? basis.equipment.id,
			position: exercise.position,
			...this.#valuesOf(planned, basis),
			...savedFieldsOfType(planned.type),
			setupRevision: this.#workout.revision,
			completedAt: completedAt.toISOString()
		});
	}

	/** Throws if the device can't save it. */
	#saveDoneSet(planned: PlannedSet, set: WorkoutSet, doneAt: Date) {
		// One that was undone may have reached the server, so it's sent as an edit.
		const mayBeOnServer = planned.undoneAt !== undefined || this.#undoneSetIds.includes(planned.id);
		if (mayBeOnServer) {
			this.#storage.editSet(this.#workout.session, set, doneAt);
		} else {
			this.#storage.saveSet(set);
		}
	}

	/** What a set shows, in kg. */
	#valuesOf(planned: PlannedSet, { workingValues, warmupValues }: ExerciseBasis): SetValues {
		const isProgrammedWarmup = planned.type === 'warmup' && planned.warmupStep !== undefined;
		// A working set that was made a warm-up has no step, so it goes on following the target.
		const startingValues = isProgrammedWarmup ? warmupValues[planned.warmupStep!] : workingValues;
		return this.#withEntered(planned, startingValues ?? workingValues);
	}

	/** What's entered for a set or saved with it, or else `startingValues`. */
	#withEntered(planned: PlannedSet, startingValues: SetValues): SetValues {
		const saved = this.#findSaved(planned.id);
		if (!saved) return { ...startingValues, ...planned.entered };
		const savedValues = valuesOfSaved(saved);
		const entered = { ...savedValues, ...planned.entered };
		// Values that can be saved have been, and may have been corrected in History since.
		const isStillToFix = 'problem' in readWorkoutSet({ ...saved, ...entered });
		return isStillToFix ? entered : savedValues;
	}

	#typeOf(planned: PlannedSet): SetType {
		const saved = this.#findSaved(planned.id);
		return saved ? typeOfSavedSet(saved) : planned.type;
	}

	#readFields({ weight, ...reps }: Partial<SetFields>, knownKg: number[]): Partial<SetValues> {
		const changed: Partial<SetValues> = {};
		if (weight !== undefined) {
			const weightKg = readTypedWeight(weight, knownKg, this.#data.weightUnit);
			changed.weightKg = blankIfUnreadable(weightKg);
		}
		for (const field of ['fullReps', 'partialReps', 'restPauseReps'] as const) {
			const value = reps[field];
			if (value !== undefined) changed[field] = blankIfUnreadable(value);
		}
		return changed;
	}

	/** Changes a done set, which keeps the time it was done. Returns whether it was saved. */
	#editSavedSet(saved: WorkoutSet, change: Partial<WorkoutSet> | SetValues): boolean {
		const checked = readWorkoutSet({ ...saved, ...change });
		if ('problem' in checked) {
			this.problem = describeSetProblem(checked.problem.field, this.#data.weightUnit);
			return false;
		}
		const isSaved = this.#tryToSave('save the change', 'make it again', () =>
			this.#storage.editSet(this.#workout.session, checked.value, this.#now())
		);
		if (isSaved) this.#readSavedSets();
		return isSaved;
	}

	/** Returns whether they were all removed. */
	#removeSavedSets(sets: readonly WorkoutSet[]): boolean {
		return this.#tryToSave('remove the sets', 'try again', () => {
			for (const set of sets) this.#storage.undoSet(set, this.#now());
		});
	}

	/** Returns whether the device could save it. If not, `problem` says so. */
	#tryToSave(action: string, retry: string, save: () => void): boolean {
		try {
			save();
			this.problem = null;
			return true;
		} catch (error) {
			console.error(`Couldn't ${action} on this device`, error);
			this.problem = `This device couldn't ${action}. Free up some space on it, then ${retry}.`;
			return false;
		}
	}

	/** Undefined once the workout is finished, because nothing can be changed then. */
	#findExercise(key: string): PlannedExercise | undefined {
		if (this.isFinished) return undefined;
		return this.#planned.find((exercise) => keyOf(exercise) === key);
	}

	/** Undefined once the workout is finished, because nothing can be changed then. */
	#find(setId: string) {
		if (this.isFinished) return undefined;
		for (const exercise of this.#planned) {
			const planned = exercise.sets.find(({ id }) => id === setId);
			if (planned) return { exercise, planned, saved: this.#findSaved(setId) };
		}
		return undefined;
	}

	#findSaved = (setId: string) => this.#savedSets.find(({ id }) => id === setId);

	/** In the order they were done. */
	#doneSetsOf({ sets }: PlannedExercise): WorkoutSet[] {
		return this.#savedSets.filter((saved) => sets.some(({ id }) => id === saved.id));
	}

	#readSavedSets() {
		const sessions = this.#storage.readSessions();
		const { id } = this.#workout.session;
		const thisSession = sessions.find(({ session }) => session.id === id);
		this.#savedSets = thisSession?.sets.map(({ set }) => set) ?? [];
		this.#undoneSetIds = thisSession?.undoneSets.map(({ set }) => set.id) ?? [];
		this.unsentSetCount = this.#storage.countWaitingSets();
		this.#pastSessions = historyForTargets(this.#data, sessions).filter(
			(session) => session.id !== id
		);
	}

	/**
	 * Work this out before changing a saved set. The page calls `refresh` as soon as one changes, and a
	 * set that only the saved sets had would be gone from the workout.
	 */
	#exercisesWith(changed: PlannedSet): PlannedExercise[] {
		const withChange = (set: PlannedSet) => (set.id === changed.id ? changed : set);
		return this.#planned.map((exercise) => ({ ...exercise, sets: exercise.sets.map(withChange) }));
	}

	#keepExercise(changed: PlannedExercise) {
		const isChanged = (exercise: PlannedExercise) => keyOf(exercise) === keyOf(changed);
		const exercises = this.#planned.map((exercise) => (isChanged(exercise) ? changed : exercise));
		this.#keep({ exercises });
	}

	#keep(change: Partial<WorkoutInProgress>) {
		this.#workout = { ...this.#workout, ...change };
		try {
			this.#storage.saveWorkout(this.#workout);
		} catch (error) {
			// It's still on the screen, and only a reload would lose it. Done says so if a set can't be
			// saved.
			console.error("Couldn't keep the change to the workout on this device", error);
		}
	}

	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- it's only read once
	#now = () => this.#storage.laterThanClear(new Date());

	#inUnit = (weightKg: number) => fieldNumber(weightKg, this.#data.weightUnit);
}
