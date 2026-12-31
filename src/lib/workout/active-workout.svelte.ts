// The workout being done: the set to do now, what's entered for it, and saving it. It holds the
// values that the workout screen's components draw, and hears about every change to them.

import {
	MAX_WEIGHT_KG,
	nextWeightDown,
	nextWeightUp,
	type Equipment
} from '#lib/equipment/index.ts';
import {
	readWorkoutSet,
	toPastSessions,
	type SessionWithSets,
	type WorkoutSet
} from '#lib/history/index.ts';
import { nextTarget } from '#lib/rules/index.ts';
import type { PickableExercise } from '#lib/ui/ExercisePicker.svelte';
import { parseNumber } from '#lib/ui/number.ts';
import { fillMessage } from '#lib/voice/index.ts';
import { workOutWarmupSets } from '#lib/warmups/index.ts';
import { fieldNumber, formatKg, toKg, type WeightUnit } from '#lib/weight.ts';
import {
	startingReps,
	type PreviousSession,
	type WorkoutChanges,
	type WorkoutValues
} from './components/index.ts';
import { pickEquipment } from './equipment.ts';
import { mergeHistory } from './merge-history.ts';
import { countSetsLeft, exercisesOf, findCurrentSet } from './progress.ts';
import type { EnteredSet, WorkoutInProgress, WorkoutStorage } from './storage.ts';

export interface WorkoutData {
	weightUnit: WeightUnit;
	/** Hidden ones too, because the setup and history can use them. */
	exercises: readonly PickableExercise[];
	equipment: readonly Equipment[];
	/** From the server, oldest first: all of it, or what the targets need. */
	history: readonly SessionWithSets[];
	/**
	 * The sets that the server had confirmed before the device asked for this. If `history` lacks one,
	 * it was removed or isn't needed. The page's own data doesn't have this.
	 */
	setIdsConfirmedBefore?: readonly string[];
}

interface Target {
	weightKg: number;
	aimReps: number;
	flag?: string;
}

export class ActiveWorkout {
	readonly #storage: WorkoutStorage;
	readonly #data: WorkoutData;
	readonly #sendWaitingSets: () => void;

	#workout: WorkoutInProgress = $state.raw()!;
	#savedSets: readonly WorkoutSet[] = $state.raw([]);
	/** Finished early, or in another tab. */
	#isEnded = $state(false);
	/** Why the set or starting weight couldn't be used. */
	problem = $state<string | null>(null);
	unsentSetCount = $state(0);

	readonly loggedSetCount = $derived.by(() => this.#savedSets.length);
	readonly setsLeft = $derived.by(() => countSetsLeft(this.#workout, this.#savedSets));

	/** Null once every programmed set is done. */
	readonly currentSet = $derived.by(() => findCurrentSet(this.#workout, this.#savedSets));
	readonly isFinished = $derived.by(() => this.#isEnded || this.currentSet === null);

	/** Sessions before this one, with those that are only on the device, oldest first. */
	#pastSessions: readonly SessionWithSets[] = $state.raw([]);

	/** Includes this workout's sets, so an exercise stays on the equipment it was started with. */
	readonly #equipment = $derived.by(() => {
		const id = this.exerciseId;
		const type = this.#equipmentType;
		const thisSession = { ...this.#workout.session, sets: [...this.#savedSets] };
		return pickEquipment(
			{ id, equipment: type },
			this.#data.equipment,
			[...this.#pastSessions, thisSession],
			this.#workout.pickedEquipmentIds[id]
		);
	});

	readonly #startingWeightKey = $derived.by(() => `${this.exerciseId} ${this.#equipment.id}`);

	readonly #target: Target | null = $derived.by(() => {
		if (!this.currentSet) return null;
		const { exercise, position } = this.currentSet;
		const givenKg = this.#workout.startingWeightsKg[this.#startingWeightKey];
		if (givenKg !== undefined) return { weightKg: givenKg, aimReps: exercise.repRange[0] };

		const target = nextTarget({
			exercise,
			rules: this.#workout.setup.progression[exercise.progression],
			equipment: this.#equipment.id,
			position,
			history: toPastSessions(this.#pastSessions),
			availableWeightsKg: this.#equipment.weightsKg
		});
		return target.kind === 'target' ? target : null;
	});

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
	}

	get dayName(): string {
		const { setup, session } = this.#workout;
		return setup.programme.days[session.setupDay].name;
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
			this.problem = this.#weightProblem();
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

	/** Ends the workout with sets left. Every set that was logged is kept. */
	finishEarly() {
		this.#storage.endWorkout();
		this.#isEnded = true;
		this.#sendWaitingSets();
	}

	/** Reads the device again, because a set was confirmed or another tab changed the workout. */
	refresh() {
		const stored = this.#storage.readWorkout();
		const isThisWorkout = stored?.session.id === this.#workout.session.id;
		if (isThisWorkout) this.#workout = stored;
		this.#readSavedSets();
		// This tab only ends a workout once its sets are done.
		if (!isThisWorkout && this.currentSet !== null) this.#isEnded = true;
	}

	get #equipmentType() {
		return this.#data.exercises.find(({ id }) => id === this.exerciseId)?.equipment;
	}

	#isSameLift = (set: WorkoutSet) =>
		!set.isWarmup && set.exercise === this.exerciseId && set.equipment === this.#equipment.id;

	#saveSet() {
		if (!this.currentSet || this.needsStartingWeight) return;
		const { exercise, position } = this.currentSet;
		const { weightKg, fullReps, partialReps, restPauseReps } = this.#entered;

		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- it's only read once
		const completedAt = new Date().toISOString();

		// A set that this refuses would be refused by the server every time it was sent.
		const checked = readWorkoutSet({
			id: crypto.randomUUID(),
			sessionId: this.#workout.session.id,
			exercise: exercise.exercise,
			equipment: this.#equipment.id,
			position,
			weightKg,
			fullReps,
			partialReps,
			restPauseReps,
			isWarmup: false,
			reachedFailure: exercise.toFailure ?? false,
			setupRevision: this.#workout.revision,
			completedAt
		});
		if ('problem' in checked) {
			this.problem = this.#describeProblem(checked.problem.field);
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
		this.#readSavedSets();
		this.#endIfFinished();
		this.#sendWaitingSets();
	}

	#endIfFinished() {
		if (this.currentSet === null) this.#storage.endWorkout();
	}

	#readSavedSets() {
		const sessions = this.#storage.readSessions();
		const { id } = this.#workout.session;
		const thisSession = sessions.find(({ session }) => session.id === id);
		this.#savedSets = thisSession?.sets.map(({ set }) => set) ?? [];
		this.unsentSetCount = sessions
			.flatMap(({ sets }) => sets)
			.filter(({ isConfirmed }) => !isConfirmed).length;

		const onDevice = sessions.map(({ session, sets, undoneSets }) => ({
			...session,
			sets: sets.map(({ set }) => set),
			undoneSetIds: undoneSets.map(({ set }) => set.id)
		}));
		this.#pastSessions = mergeHistory(
			this.#data.history,
			onDevice,
			this.#data.setIdsConfirmedBefore
		).filter((session) => session.id !== id);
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

	/**
	 * The kg for a weight in the person's unit. A field shows a rounded number, so one that matches
	 * the target or a weight on the equipment means exactly that weight (docs/adr/0018).
	 */
	#readWeight(weight: number | null): number | null {
		if (weight === null) return null;
		const knownKg = [this.#target?.weightKg ?? [], this.#equipment.weightsKg].flat();
		return (
			knownKg.find((weightKg) => this.#inUnit(weightKg) === weight) ??
			toKg(weight, this.#data.weightUnit)
		);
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

	#describeProblem(field: string): string {
		switch (field) {
			case 'weightKg':
				return this.#weightProblem();
			case 'fullReps':
				return 'Enter your reps as a whole number, 0 or more.';
			case 'partialReps':
				return 'Enter your partials as a whole number, 0 or more.';
			case 'restPauseReps':
				return 'Enter your rest-pause reps as a whole number, 0 or more.';
			default:
				return "This set can't be saved. Reload the page, then try again.";
		}
	}

	#weightProblem = () =>
		`Enter a weight from 0 to ${formatKg(MAX_WEIGHT_KG, this.#data.weightUnit)}.`;
}
