// The workout being done: the set to do now, what's entered for it, and saving it. It holds the
// values that the workout screen's components draw, and hears about every change to them.

import {
	DEFAULT_BAR_KG,
	MAX_WEIGHT_KG,
	nextWeightDown,
	nextWeightUp,
	platesPerSide,
	type Equipment
} from '#lib/equipment/index.ts';
import { readWorkoutSet, type SessionWithSets, type WorkoutSet } from '#lib/history/index.ts';
import type { PickableExercise } from '#lib/ui/ExercisePicker.svelte';
import { parseNumber } from '#lib/ui/number.ts';
import { fillMessage } from '#lib/voice/index.ts';
import { workOutWarmupSets } from '#lib/warmups/index.ts';
import { fieldNumber, type WeightUnit } from '#lib/weight.ts';
import {
	startingReps,
	type Load,
	type PreviousSession,
	type WorkoutChanges,
	type WorkoutValues
} from './components/index.ts';
import { summarizeWorkout, type FinishSummary } from './finish-summary.ts';
import {
	countSetsLeft,
	dayNameOf,
	exercisesOf,
	findCurrentSet,
	findSetsLeft,
	isWorkoutComplete,
	type CurrentSet
} from './progress.ts';
import { describeSetProblem, readTypedWeight, weightProblem } from './set-fields.ts';
import type { EnteredSet, SetValues, WorkoutInProgress, WorkoutStorage } from './storage.ts';
import type { EquipmentInUse } from './equipment.ts';
import { equipmentFor, historyForTargets, targetFor } from './targets.ts';

export interface WorkoutData {
	weightUnit: WeightUnit;
	/** Hidden ones too, because the setup and history can use them. */
	exercises: readonly PickableExercise[];
	equipment: readonly Equipment[];
	/** The sizes of plate they have, for all their barbells, heaviest first. */
	platesKg: readonly number[];
	/** From the server, oldest first: all of it, or what the targets need. */
	history: readonly SessionWithSets[];
	/**
	 * The last change to each set that the server had confirmed before the device asked for this. If
	 * `history` lacks one of those sets, it was removed or isn't needed. The page's own data doesn't have
	 * this.
	 */
	changeIdsConfirmedBefore?: readonly string[];
}

interface Target {
	weightKg: number;
	aimReps: number;
	flag?: string;
}

/** What someone is told before they cancel a workout. Warm-ups that are ticked count as done. */
export function describeSetsToDelete(doneSetCount: number): string {
	if (doneSetCount === 0) return 'No sets are done, so none will be deleted.';
	const sets = doneSetCount === 1 ? '1 done set' : `${doneSetCount} done sets`;
	return `This deletes ${sets}. You can't undo it.`;
}

/** Why the sets left can't be completed. Null if none of them lacks a weight. */
export function describeMissingWeights(exerciseNames: readonly string[]): string | null {
	if (exerciseNames.length === 0) return null;
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- it's only read once
	const names = new Intl.ListFormat('en-GB').format(new Set(exerciseNames));
	return `To complete sets, first enter a weight for ${names}.`;
}

export class ActiveWorkout {
	readonly #storage: WorkoutStorage;
	readonly #data: WorkoutData;
	readonly #sendWaitingSets: () => void;

	#workout: WorkoutInProgress = $state.raw()!;
	#savedSets: readonly WorkoutSet[] = $state.raw([]);
	/** Finished early, or in another tab. */
	#isEnded = $state(false);
	/** See `summary`. */
	#summary = $state.raw<FinishSummary | null>();
	/** Why the set or starting weight couldn't be used. */
	problem = $state<string | null>(null);
	/** Why the workout couldn't be cancelled. */
	cancelProblem = $state<string | null>(null);
	/** Why the sets left weren't completed. */
	completeProblem = $state<string | null>(null);
	#isCancelled = $state(false);
	unsentSetCount = $state(0);

	readonly loggedSetCount = $derived.by(() => this.#savedSets.length);
	readonly setsLeft = $derived.by(() => countSetsLeft(this.#workout, this.#savedSets));

	/** Null once every programmed set is done. */
	readonly currentSet = $derived.by(() => findCurrentSet(this.#workout, this.#savedSets));
	readonly isFinished = $derived.by(() => this.#isEnded || this.currentSet === null);

	/** Sessions before this one, with those that are only on the device, oldest first. */
	#pastSessions: readonly SessionWithSets[] = $state.raw([]);

	readonly #equipment = $derived.by(() => this.#equipmentFor(this.exerciseId));

	readonly #startingWeightKey = $derived.by(() => `${this.exerciseId} ${this.#equipment.id}`);

	readonly #target: Target | null = $derived.by(() =>
		this.currentSet ? this.#targetOf(this.currentSet, this.#equipment) : null
	);

	readonly needsStartingWeight = $derived.by(
		() => this.currentSet !== null && this.#target === null
	);

	/** The last set done here with the same exercise and equipment. A swap or new equipment has none. */
	readonly #previousSet = $derived.by(() =>
		this.#savedSets.findLast(
			(set) => set.position === this.currentSet?.position && this.#isSameLift(set)
		)
	);

	/** What's entered for this set, or what it starts at until something is. */
	readonly #entered: EnteredSet = $derived.by(() => {
		const position = this.currentSet?.position ?? 0;
		const setNumber = this.currentSet?.setNumber ?? 0;
		const { enteredSet, setup } = this.#workout;
		if (enteredSet?.position === position && enteredSet.setNumber === setNumber) return enteredSet;

		return {
			position,
			setNumber,
			weightKg: this.#previousSet?.weightKg ?? this.#target?.weightKg ?? null,
			fullReps: startingReps(setup.screens.workout, this.#target?.aimReps ?? null),
			partialReps: 0,
			restPauseReps: 0
		};
	});

	readonly #previousSessions: PreviousSession[] = $derived.by(() => {
		return this.#pastSessions
			.map(({ date, sets }) => ({ date, sets: sets.filter(this.#isSameLift) }))
			.filter(({ sets }) => sets.length > 0)
			.reverse()
			.map(({ date, sets }) => ({
				date,
				sets: sets.map((set) => ({
					weight: this.#inUnit(set.weightKg),
					reps: set.fullReps,
					partials: set.partialReps,
					restPauseReps: set.restPauseReps
				}))
			}));
	});

	readonly #warmupSets = $derived.by(() => {
		if (!this.currentSet || !this.#target) return [];
		return workOutWarmupSets(
			this.currentSet.exercise,
			this.#workout.setup.warmups,
			this.#target.weightKg,
			this.#equipment.weightsKg
		).map(({ weight, reps }) => ({ weight: this.#inUnit(weight), reps }));
	});

	/** What the workout screen's components draw. */
	readonly values: WorkoutValues = $derived.by(() => {
		const { weightKg, fullReps, partialReps, restPauseReps } = this.#entered;
		const { weightsKg } = this.#equipment;
		const downKg = weightKg === null ? undefined : nextWeightDown(weightKg, weightsKg);
		// With no weight entered, the plus button goes back to the target.
		const upKg = weightKg === null ? this.#target?.weightKg : nextWeightUp(weightKg, weightsKg);
		const lastSet = this.#savedSets.at(-1);
		return {
			exercise: this.exerciseName,
			unit: this.#data.weightUnit,
			targetWeight: this.#inUnitOrNull(this.#target?.weightKg),
			aimReps: this.#target?.aimReps ?? null,
			weight: this.#inUnitOrNull(weightKg),
			load: this.#load(weightKg),
			nextWeightDown: this.#inUnitOrNull(downKg),
			nextWeightUp: this.#inUnitOrNull(upKg),
			reps: fullReps,
			partials: partialReps,
			restPauseReps,
			previousSessions: this.#previousSessions,
			warmupSets: this.#warmupSets,
			cueMessage: this.#cueMessage(),
			nextExercise: this.#nextExerciseName(),
			lastSetSavedAt: lastSet ? Date.parse(lastSet.completedAt) : null,
			timerStartPressedAt: this.#workout.timerStartPressedAt
		};
	});

	readonly changes: WorkoutChanges = {
		onWeightChange: (weight) => this.#enter({ weightKg: this.#readWeight(weight) }),
		onRepsChange: (fullReps) => this.#enter({ fullReps }),
		onPartialsChange: (partialReps) => this.#enter({ partialReps }),
		onRestPauseRepsChange: (restPauseReps) => this.#enter({ restPauseReps }),
		onTimerStart: (kind, pressedAt) => {
			const timerStartPressedAt = { ...this.#workout.timerStartPressedAt, [kind]: pressedAt };
			this.#keep({ timerStartPressedAt });
		},
		onDone: () => this.#saveSet()
	};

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
		this.#endIfFinished();
		this.#summarizeIfFinished();
	}

	/**
	 * What the Finish screen says, as it was when the workout finished. Undefined until then, and null if
	 * no working set was done.
	 */
	get summary(): FinishSummary | null | undefined {
		return this.#summary;
	}

	/** Whether it was cancelled here. In another tab it's only known to have ended. */
	get isCancelled(): boolean {
		return this.#isCancelled;
	}

	get dayName(): string {
		return dayNameOf(this.#workout);
	}

	get exerciseName(): string {
		return this.#nameOf(this.exerciseId);
	}

	get exerciseId(): string {
		return this.currentSet?.exercise.exercise ?? '';
	}

	get equipmentId(): string {
		return this.#equipment.id;
	}

	/** Null when the person has no equipment of the exercise's type, and hasn't picked any. */
	get equipmentName(): string | null {
		return this.#data.equipment.find(({ id }) => id === this.#equipment.id)?.name ?? null;
	}

	/** All of the person's equipment, with the exercise's own type first. */
	get equipmentChoices(): Equipment[] {
		const isOwnType = ({ type }: Equipment) => type === this.#equipmentType;
		const { equipment } = this.#data;
		return [...equipment.filter(isOwnType), ...equipment.filter((piece) => !isOwnType(piece))];
	}

	get exercisesToSwapTo(): PickableExercise[] {
		return this.#data.exercises.filter(({ id }) => id !== this.exerciseId);
	}

	get screen() {
		return this.#workout.setup.screens.workout;
	}

	/** What's typed for a starting weight that isn't given yet. */
	get typedStartingWeight(): string {
		const typed = this.#workout.typedStartingWeight;
		return typed?.key === this.#startingWeightKey ? typed.text : '';
	}

	set typedStartingWeight(text: string) {
		this.problem = null;
		this.#keep({ typedStartingWeight: { key: this.#startingWeightKey, text } });
	}

	giveStartingWeight() {
		const weightKg = this.#readWeight(parseNumber(this.typedStartingWeight));
		// Also false for NaN, which is what unreadable text comes to.
		const isUsable = weightKg !== null && weightKg >= 0 && weightKg <= MAX_WEIGHT_KG;
		if (!isUsable) {
			this.problem = weightProblem(this.#data.weightUnit);
			return;
		}
		this.problem = null;
		const startingWeightsKg = {
			...this.#workout.startingWeightsKg,
			[this.#startingWeightKey]: weightKg
		};
		this.#keep({ startingWeightsKg, typedStartingWeight: null });
	}

	/** Takes back the last set, and returns to it with what was logged filled in. */
	undoLastSet() {
		const set = this.#savedSets.at(-1);
		if (!set || this.isFinished) return;
		try {
			// eslint-disable-next-line svelte/prefer-svelte-reactivity -- it's only read once
			this.#storage.undoSet(set, new Date());
		} catch (error) {
			console.error("Couldn't undo the set on this device", error);
			this.problem =
				"This device couldn't undo the set. Free up some space on it, then press Undo again.";
			return;
		}
		this.problem = null;
		this.#readSavedSets();

		const { exercise, equipment, position, weightKg, fullReps, partialReps, restPauseReps } = set;
		const { swappedInExerciseIds, pickedEquipmentIds } = this.#workout;
		const setsStillDone = this.#savedSets.filter((saved) => saved.position === position);
		this.#keep({
			// The exercise or equipment may have been changed since the set was done.
			swappedInExerciseIds: { ...swappedInExerciseIds, [position]: exercise },
			pickedEquipmentIds: { ...pickedEquipmentIds, [exercise]: equipment },
			enteredSet: {
				position,
				setNumber: setsStillDone.length + 1,
				weightKg,
				fullReps,
				partialReps,
				restPauseReps
			}
		});
		this.#sendWaitingSets();
	}

	/** Replaces the current exercise for the sets that are left, in this workout only. */
	swapExercise(exerciseId: string) {
		if (!this.currentSet || exerciseId === this.exerciseId) return;
		const { position } = this.currentSet;
		this.problem = null;
		this.#keep({
			swappedInExerciseIds: { ...this.#workout.swappedInExerciseIds, [position]: exerciseId },
			enteredSet: null
		});
	}

	/** Uses this equipment for the current exercise, for the rest of the workout. */
	useEquipment(equipmentId: string) {
		if (!this.currentSet || equipmentId === this.#equipment.id) return;
		this.problem = null;
		this.#keep({
			pickedEquipmentIds: { ...this.#workout.pickedEquipmentIds, [this.exerciseId]: equipmentId },
			enteredSet: null
		});
	}

	/** Why `completeSets` can't be used. Null if every set left has a weight. */
	get whyCannotComplete(): string | null {
		const lackingWeight = findSetsLeft(this.#workout, this.#savedSets).filter((set, index) => {
			// The first is the current set, which is done with what's on screen.
			if (index === 0) return this.needsStartingWeight || this.#entered.weightKg === null;
			const equipment = this.#equipmentFor(set.exercise.exercise);
			return this.#targetOf(set, equipment) === null;
		});
		return describeMissingWeights(
			lackingWeight.map(({ exercise }) => this.#nameOf(exercise.exercise))
		);
	}

	/**
	 * Saves every set left and so ends the workout: the current one with what's entered, and each later
	 * one with its target. If one can't be saved, `completeProblem` says why.
	 */
	completeSets() {
		if (this.isFinished || this.whyCannotComplete) return;
		this.completeProblem = null;
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- it's only read once
		const firstTime = this.#storage.laterThanClear(new Date()).getTime();
		const toSave: WorkoutSet[] = [];
		for (const [index, set] of findSetsLeft(this.#workout, this.#savedSets).entries()) {
			const equipment = this.#equipmentFor(set.exercise.exercise);
			const target = this.#targetOf(set, equipment);
			const values =
				index === 0
					? this.#entered
					: {
							weightKg: target!.weightKg,
							fullReps: target!.aimReps,
							partialReps: 0,
							restPauseReps: 0
						};
			// A millisecond apart, so that they stay in order.
			// eslint-disable-next-line svelte/prefer-svelte-reactivity -- it's only read once
			const completedAt = new Date(firstTime + index);
			const checked = this.#readDoneSet(set, equipment.id, values, completedAt);
			if ('problem' in checked) {
				const name = this.#nameOf(set.exercise.exercise);
				const problem = describeSetProblem(checked.problem.field, this.#data.weightUnit);
				this.completeProblem = `${name}, set ${set.setNumber}: ${problem}`;
				return;
			}
			toSave.push(checked.value);
		}

		try {
			for (const set of toSave) this.#storage.saveSet(set);
		} catch (error) {
			console.error("Couldn't save the sets on this device", error);
			this.completeProblem =
				"This device couldn't save the sets. Free up some space on it, then press Complete sets again.";
		}
		this.#afterSaving();
	}

	/** Ends the workout with sets left. Every set that was logged is kept. */
	finishEarly() {
		this.#storage.endWorkout();
		this.#isEnded = true;
		this.#summarizeIfFinished();
		this.#sendWaitingSets();
	}

	/** Deletes every done set and ends the workout. If the device can't, `cancelProblem` says so. */
	cancel() {
		if (this.isFinished) return;
		this.cancelProblem = null;
		try {
			// eslint-disable-next-line svelte/prefer-svelte-reactivity -- it's only read once
			this.#storage.cancelWorkout(new Date());
		} catch (error) {
			console.error("Couldn't cancel the workout on this device", error);
			this.cancelProblem =
				"This device couldn't cancel the workout. Free up some space on it, then try again.";
			return;
		}
		this.#isCancelled = true;
		this.refresh();
		this.#sendWaitingSets();
	}

	/** Resolves once what has been done so far is on the device. See `WorkoutStorage`. */
	savedOrWaitingForServer(): Promise<void> {
		return this.#storage.savedOrWaitingForServer();
	}

	/** Reads the device again, because a set was confirmed or another tab changed the workout. */
	refresh() {
		const stored = this.#storage.readWorkout();
		const isThisWorkout = stored?.session.id === this.#workout.session.id;
		if (isThisWorkout) this.#workout = stored;
		this.#readSavedSets();
		// This tab only ends a workout once its sets are done.
		if (!isThisWorkout && this.currentSet !== null) this.#isEnded = true;
		this.#summarizeIfFinished();
	}

	get #equipmentType() {
		return this.#data.exercises.find(({ id }) => id === this.exerciseId)?.equipment;
	}

	/** What the load picture draws for this weight on the equipment in use. */
	#load(weightKg: number | null): Load | null {
		const piece = this.#data.equipment.find(({ id }) => id === this.#equipment.id);
		// Bodyweight needs no equipment of the person's own, and no weight.
		if ((piece?.type ?? this.#equipmentType) === 'bodyweight') {
			return { equipment: 'bodyweight', weightKg: weightKg ?? 0 };
		}
		const isUsable = weightKg !== null && weightKg >= 0 && weightKg <= MAX_WEIGHT_KG;
		if (!piece || !isUsable) return null;

		if (piece.type !== 'barbell') {
			return { equipment: piece.type, weightKg, weightsKg: this.#equipment.weightsKg };
		}
		const barKg = piece.barKg ?? DEFAULT_BAR_KG;
		const plates = platesPerSide({ weightKg, barKg, platesKg: this.#data.platesKg });
		return { equipment: piece.type, weightKg, platesPerSide: plates };
	}

	#isSameLift = (set: WorkoutSet) =>
		!set.isWarmup && set.exercise === this.exerciseId && set.equipment === this.#equipment.id;

	#equipmentFor(exerciseId: string): EquipmentInUse {
		// Includes this workout's sets, so an exercise stays on the equipment it was started with.
		const thisSession = { ...this.#workout.session, sets: [...this.#savedSets] };
		return equipmentFor(
			exerciseId,
			this.#data,
			[...this.#pastSessions, thisSession],
			this.#workout.pickedEquipmentIds[exerciseId]
		);
	}

	/** Null if a starting weight is needed. */
	#targetOf({ exercise, position }: CurrentSet, equipment: EquipmentInUse): Target | null {
		const givenKg = this.#workout.startingWeightsKg[`${exercise.exercise} ${equipment.id}`];
		if (givenKg !== undefined) return { weightKg: givenKg, aimReps: exercise.repRange[0] };

		const { progression } = this.#workout.setup;
		return targetFor(exercise, position, progression, equipment, this.#pastSessions);
	}

	/** The set as it would be saved, or what's wrong with it. */
	#readDoneSet(
		{ exercise, position }: CurrentSet,
		equipmentId: string,
		{ weightKg, fullReps, partialReps, restPauseReps }: SetValues,
		completedAt: Date
	) {
		// A set that this refuses would be refused by the server every time it was sent.
		return readWorkoutSet({
			id: crypto.randomUUID(),
			sessionId: this.#workout.session.id,
			exercise: exercise.exercise,
			equipment: equipmentId,
			position,
			weightKg,
			fullReps,
			partialReps,
			restPauseReps,
			isWarmup: false,
			reachedFailure: exercise.toFailure ?? false,
			setupRevision: this.#workout.revision,
			completedAt: completedAt.toISOString()
		});
	}

	#saveSet() {
		if (!this.currentSet || this.needsStartingWeight) return;

		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- it's only read once
		const completedAt = this.#storage.laterThanClear(new Date());
		const checked = this.#readDoneSet(
			this.currentSet,
			this.#equipment.id,
			this.#entered,
			completedAt
		);
		if ('problem' in checked) {
			this.problem = describeSetProblem(checked.problem.field, this.#data.weightUnit);
			return;
		}

		try {
			this.#storage.saveSet(checked.value);
		} catch (error) {
			console.error("Couldn't save the set on this device", error);
			this.problem =
				"This device couldn't save the set. Free up some space on it, then press Done again.";
			return;
		}
		this.problem = null;
		this.#afterSaving();
	}

	#afterSaving() {
		this.#readSavedSets();
		this.#endIfFinished();
		this.#summarizeIfFinished();
		this.#sendWaitingSets();
	}

	#endIfFinished() {
		if (isWorkoutComplete(this.#workout, this.#savedSets)) this.#storage.endWorkout();
	}

	/** Only the first time, because the device's copy of the workout can be removed later. */
	#summarizeIfFinished() {
		if (!this.isFinished || this.#summary !== undefined) return;
		const programmedBeforeSwaps = exercisesOf({ ...this.#workout, swappedInExerciseIds: {} });
		const done = this.#savedSets
			.toSorted((a, b) => a.position - b.position)
			.map((set) => ({
				position: set.position,
				programmed: programmedBeforeSwaps[set.position - 1],
				sets: [set]
			}));
		this.#summary = summarizeWorkout(
			{ ...this.#workout, dayName: this.dayName },
			done,
			historyForTargets(this.#data, this.#storage.readSessions()),
			this.#data
		);
	}

	#readSavedSets() {
		const sessions = this.#storage.readSessions();
		const { id } = this.#workout.session;
		const thisSession = sessions.find(({ session }) => session.id === id);
		this.#savedSets = thisSession?.sets.map(({ set }) => set) ?? [];
		this.unsentSetCount = this.#storage.countWaitingSets();
		this.#pastSessions = historyForTargets(this.#data, sessions).filter(
			(session) => session.id !== id
		);
	}

	#enter(change: Partial<EnteredSet>) {
		this.problem = null;
		this.#keep({ enteredSet: { ...this.#entered, ...change } });
	}

	#keep(change: Partial<WorkoutInProgress>) {
		this.#workout = { ...this.#workout, ...change };
		try {
			this.#storage.saveWorkout(this.#workout);
		} catch (error) {
			// It's still on the screen, and only a reload would lose it. Done says so if a set can't be
			// saved.
			console.error("Couldn't keep what was entered on this device", error);
		}
	}

	#readWeight(weight: number | null): number | null {
		const knownKg = [this.#target?.weightKg ?? [], this.#equipment.weightsKg].flat();
		return readTypedWeight(weight, knownKg, this.#data.weightUnit);
	}

	#cueMessage(): string | null {
		if (!this.#target) return null;
		const { voice } = this.#workout.setup;
		const { flag, weightKg, aimReps } = this.#target;
		// The flag explains the new target, so it's only news on the first set with it.
		const isFirstSet = this.#previousSet === undefined;
		const messages = [isFirstSet && flag ? voice[flag] : undefined, voice.beforeSet];
		const values = { weightKg, aimReps, exercise: this.exerciseName };
		const filled = messages.flatMap((message) =>
			message ? fillMessage(message, values, this.#data.weightUnit) : []
		);
		return filled.length > 0 ? filled.join(' ') : null;
	}

	#nextExerciseName(): string | null {
		if (!this.currentSet) return null;
		// Positions count from 1, so this is the one after the current exercise.
		const next = exercisesOf(this.#workout)[this.currentSet.position];
		return next ? this.#nameOf(next.exercise) : null;
	}

	#nameOf = (exerciseId: string) =>
		this.#data.exercises.find(({ id }) => id === exerciseId)?.name ?? 'Unknown exercise';

	#inUnit = (weightKg: number) => fieldNumber(weightKg, this.#data.weightUnit);

	#inUnitOrNull = (weightKg: number | null | undefined) =>
		weightKg == null ? null : this.#inUnit(weightKg);
}
