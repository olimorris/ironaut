// The one-page workout screen: the words and values it shows, and what its controls do. It draws
// nothing. The components in `one-page/` draw what this gives them.

import { DEFAULT_BAR_KG } from '#lib/equipment/defaults.ts';
import { MAX_WEIGHT_KG, weightsOf, type Equipment } from '#lib/equipment/index.ts';
import { platesPerSide, type PlatesPerSide } from '#lib/equipment/plates.ts';
import type { EquipmentType } from '#lib/exercises/index.ts';
import type { PickableExercise } from '#lib/ui/ExercisePicker.svelte';
import { editable, parseNumber } from '#lib/ui/number.ts';
import { fieldNumber, formatConverted, type WeightUnit } from '#lib/weight.ts';
import { describeMissingWeights, type WorkoutData } from './active-workout.svelte.ts';
import { formatCountdown, secondsLeft } from './components/countdown.ts';
import {
	exerciseKey,
	OpenWorkout,
	type OpenExercise,
	type OpenSet
} from './open-workout.svelte.ts';
import { describeResult, findBestSet, type FinishSummary } from './finish-summary.ts';
import type { SetType, WorkoutInProgress, WorkoutStorage } from './storage.ts';

/** What a stepper shows, and where its buttons go. A null button can't go further. */
export interface StepperValues {
	value: number | null;
	nextDown: number | null;
	nextUp: number | null;
}

export type NumberField = 'weight' | 'reps';

export interface SetRow {
	id: string;
	/** Such as "Barbell bench press, set 2", to name the row's controls. */
	name: string;
	/** What the type badge shows: a working set's number, F if it's to failure, or W. */
	badge: string;
	type: SetType;
	typeName: string;
	isDone: boolean;
	/** Whether it's the set to do next. At most one row on the page is. */
	isCurrent: boolean;
	/** What the weight and reps fields hold. */
	weight: string;
	reps: string;
	/** The same numbers, as the panel's steppers take them. */
	weightStepper: StepperValues;
	repsStepper: StepperValues;
	/** Such as "60 kg × 8". Null if there's no matching set from last time. */
	lastResult: string | null;
	/** `lastResult` as the Last column shows it, such as "60 × 8". */
	lastResultWithoutUnit: string | null;
	/** The equipment's name, if this set isn't on the exercise's. */
	otherEquipment: string | null;
	/** Why it couldn't be ticked or changed, and the fields to put right. */
	problem: string | null;
	isWeightInvalid: boolean;
	isRepsInvalid: boolean;
}

/** What the load picture draws. */
export interface BarbellLoad {
	/** The whole weight, bar included. */
	weightKg: number;
	platesPerSide: PlatesPerSide;
}

/** What the large load picture draws, for any equipment. `LoadPicture` takes it as it is. */
export interface CurrentLoad {
	equipment: EquipmentType;
	/** For a barbell, bar included. For a dumbbell, the weight of one. */
	weightKg: number;
	/** For a barbell. */
	platesPerSide?: PlatesPerSide;
	/** Every weight a machine or cable can be set to, lightest first. */
	weightsKg?: readonly number[];
}

/** The set to do next, as the pane beside the list shows it. Its row shows the same set. */
export interface CurrentSet {
	id: string;
	/** Such as "Working set, set 3 of 5". Warm-ups are counted apart from the other sets. */
	typeAndPlace: string;
	exerciseName: string;
	targetReason: string;
	/** Null if there's no picture, such as with no weight. */
	load: CurrentLoad | null;
	note: string | null;
	lastResult: string | null;
	weightStepper: StepperValues;
	repsStepper: StepperValues;
	/** The row's problem, such as why it couldn't be ticked. */
	problem: string | null;
}

/** What the pane beside the list shows while there's no set to do. */
export interface NothingToDo {
	heading: string;
	/** The best working set of each exercise with one done, in the list's order, such as "100 × 5". */
	bestSets: { key: string; name: string; result: string }[];
	/** The one that "Add set" adds to. Null if there are no exercises. */
	lastExercise: { key: string; name: string } | null;
}

export interface ExerciseBlock {
	key: string;
	name: string;
	/** Such as "Superset, 1 of 2". Null if it isn't in one. */
	supersetLabel: string | null;
	hasCurrentSet: boolean;
	note: string | null;
	/** Such as "Aim for 62.5 kg × 6. You got 60 kg × 10 last time." */
	targetReason: string;
	flagMessage: string | null;
	equipmentName: string;
	/**
	 * The rest after each working and to-failure set, such as "1:30". Null if they differ, or if no
	 * rest follows any of them.
	 */
	rest: string | null;
	/** For the next set to do, or the last set once all are done. Null if there's no picture. */
	load: BarbellLoad | null;
	/** Null unless a starting weight is needed. */
	startingWeight: { text: string; reps: number; problem: string | null } | null;
	rows: SetRow[];
}

/** The exercises of one superset, or one exercise that isn't in any. */
export interface ExerciseGroup {
	key: string;
	isSuperset: boolean;
	exercises: ExerciseBlock[];
}

/**
 * What the rest control shows, and so what pressing it does: a running rest's countdown, that a rest
 * is over, or how long a rest started by hand would be.
 */
export type RestControl =
	{ state: 'resting' | 'idle'; time: string } | { state: 'over'; time: null };

/** What a panel over the page is about. */
export type PanelSubject =
	| { kind: 'set'; setId: string }
	/** A set's weight and reps. `field` is the one that was tapped. */
	| { kind: 'numbers'; setId: string; field: NumberField }
	| { kind: 'exercise' | 'equipment' | 'swap'; key: string }
	/** `fromPane` is set if the pane beside the list asked, which then gets the focus back. */
	| { kind: 'add'; fromPane?: boolean }
	| { kind: 'options' | 'finish' | 'cancel' };

export const SET_TYPES: readonly { type: SetType; name: string }[] = [
	{ type: 'warmup', name: 'Warm-up' },
	{ type: 'working', name: 'Working' },
	{ type: 'toFailure', name: 'To failure' }
];

/** Where the focus can be sent. The drawing marks each of these with `data-focus`. */
export const FOCUS = {
	badge: (setId: string) => `badge ${setId}`,
	weight: (setId: string) => `weight ${setId}`,
	reps: (setId: string) => `reps ${setId}`,
	addSet: (key: string) => `add-set ${key}`,
	options: (key: string) => `options ${key}`,
	addExercise: 'add-exercise',
	restControl: 'rest-control',
	currentSetHeading: 'current-set-heading'
};

/** How much one press adds to a rest or takes from it. */
const REST_STEP_SECONDS = 15;

const TYPE_IN_PANE: Record<SetType, string> = {
	warmup: 'Warm-up',
	working: 'Working set',
	toFailure: 'Set to failure'
};

const roundedAsShown = (value: number | null) =>
	value === null || Number.isNaN(value) ? null : Math.round(value * 100) / 100;

/** The exercises of each superset together, and each other exercise on its own. */
function groupBySuperset(exercises: readonly OpenExercise[]): OpenExercise[][] {
	const groups: OpenExercise[][] = [];
	for (const exercise of exercises) {
		const { supersetPosition } = exercise;
		const last = groups.at(-1);
		if (supersetPosition !== null && last?.[0].supersetPosition === supersetPosition) {
			last.push(exercise);
		} else {
			groups.push([exercise]);
		}
	}
	return groups;
}

/** A superset's sets in the order they're done: every warm-up, then set 1 of each, then set 2. */
function supersetSetsInOrder(members: readonly OpenExercise[]): OpenSet[] {
	const warmups = members.flatMap(({ sets }) => sets.filter(({ type }) => type === 'warmup'));
	// A swap part way through leaves two exercises at one place, and the second counts on from the
	// first, as it does for rests.
	const places: { position: number; sets: OpenSet[] }[] = [];
	for (const { position, sets } of members) {
		const others = sets.filter(({ type }) => type !== 'warmup');
		const place = places.find((earlier) => earlier.position === position);
		if (place) {
			place.sets.push(...others);
		} else {
			places.push({ position, sets: others });
		}
	}
	const roundCount = Math.max(...places.map(({ sets }) => sets.length));
	const rounds = Array.from({ length: roundCount }, (_, round) =>
		places.flatMap(({ sets }) => sets.slice(round, round + 1))
	);
	return [...warmups, ...rounds.flat()];
}

/** The rest that every set but the warm-ups has. Null if they differ, or have none. */
function sharedRest(sets: readonly OpenSet[]): string | null {
	const rests = new Set(
		sets.filter(({ type }) => type !== 'warmup').map(({ restSeconds }) => restSeconds)
	);
	const [seconds = null] = rests;
	return rests.size === 1 && seconds !== null ? formatCountdown(seconds) : null;
}

/** The first set that isn't done, in the order the page's sets are done. Null if all are. */
function findCurrentSetId(groups: readonly OpenExercise[][]): string | null {
	const sets = groups.flatMap((members) =>
		members[0].supersetPosition === null ? members[0].sets : supersetSetsInOrder(members)
	);
	return sets.find(({ isDone }) => !isDone)?.id ?? null;
}

export class OnePageWorkout {
	readonly #open: OpenWorkout;
	readonly #data: WorkoutData;

	/** The text in fields that have been typed in, so that "42." isn't rewritten as it's typed. */
	#typed: Record<string, string> = $state({});
	/** The row or exercise that `problem` is about. */
	#problemAt = $state<string | null>(null);

	isPanelOpen = $state(false);
	/** Stays set while the panel closes. */
	panel = $state.raw<PanelSubject>({ kind: 'add' });
	isConfirmingRemoval = $state(false);
	/** Why the workout couldn't be cancelled, for the panel that asks about it. */
	cancelProblem = $state<string | null>(null);
	/** Why the sets left weren't completed, for the panel that offers to. */
	completeProblem = $state<string | null>(null);
	/** Set when the focus has to move, because what had it has gone. */
	focusRequest = $state.raw<{ target: string } | null>(null);
	/** The time as last read, which the rest and the time so far are counted to. */
	#clock = $state(Date.now());

	/** The exercises as the page shows them, with each superset's together. */
	readonly groups: ExerciseGroup[] = $derived.by(() => {
		const openGroups = groupBySuperset(this.#open.exercises);
		const currentSetId = findCurrentSetId(openGroups);
		const timesSeen: Record<string, number> = {};
		return openGroups.map((members) => {
			const isSuperset = members[0].supersetPosition !== null;
			const exercises = members.map((exercise, index) => {
				const count = (timesSeen[exercise.name] = (timesSeen[exercise.name] ?? 0) + 1);
				// Two blocks can be the same exercise, and their controls still need names of their own.
				const name = count === 1 ? exercise.name : `${exercise.name} (${count})`;
				const supersetLabel = isSuperset ? `Superset, ${index + 1} of ${members.length}` : null;
				return this.#block(exercise, name, supersetLabel, currentSetId);
			});
			// Not the superset's place: part of a swapped exercise can be moved away from the others, and
			// then two groups have the same one.
			const key = isSuperset ? `superset-${exercises[0].key}` : exercises[0].key;
			return { key, isSuperset, exercises };
		});
	});

	readonly exercises: ExerciseBlock[] = $derived(this.groups.flatMap((group) => group.exercises));

	/** Null once every set is done, or while there are no sets. */
	readonly currentSet: CurrentSet | null = $derived.by(() => {
		const block = this.exercises.find(({ hasCurrentSet }) => hasCurrentSet);
		const row = block?.rows.find(({ isCurrent }) => isCurrent);
		if (!block || !row) return null;
		const exercise = this.#openExercise(block.key)!;
		const set = exercise.sets.find(({ id }) => id === row.id)!;
		const isWarmup = row.type === 'warmup';
		const sameKind = block.rows.filter(({ type }) => (type === 'warmup') === isWarmup);
		const place = sameKind.indexOf(row) + 1;
		return {
			id: row.id,
			typeAndPlace: `${TYPE_IN_PANE[row.type]}, set ${place} of ${sameKind.length}`,
			exerciseName: block.name,
			targetReason: block.targetReason,
			load: this.#loadOf(set, exercise.exerciseId),
			note: block.note,
			lastResult: row.lastResult,
			weightStepper: row.weightStepper,
			repsStepper: row.repsStepper,
			problem: row.problem
		};
	});

	/** Null while there's a set to do. */
	readonly nothingToDo: NothingToDo | null = $derived.by(() => {
		if (this.currentSet) return null;
		const last = this.exercises.at(-1);
		return {
			heading: last ? this.progress : 'Add your first exercise',
			bestSets: this.exercises.flatMap(({ key, name }) => {
				const result = this.#bestResult(key);
				return result ? [{ key, name, result }] : [];
			}),
			lastExercise: last ? { key: last.key, name: last.name } : null
		};
	});

	constructor(
		storage: WorkoutStorage,
		workout: WorkoutInProgress,
		data: WorkoutData,
		sendWaitingSets: () => void
	) {
		this.#data = data;
		this.#open = new OpenWorkout(storage, workout, data, sendWaitingSets);
	}

	get dayName(): string {
		return this.#open.dayName;
	}

	get isFinished(): boolean {
		return this.#open.isFinished;
	}

	get isCancelled(): boolean {
		return this.#open.isCancelled;
	}

	get summary(): FinishSummary | null | undefined {
		return this.#open.summary;
	}

	get unsentSetCount(): number {
		return this.#open.unsentSetCount;
	}

	get unit(): WeightUnit {
		return this.#data.weightUnit;
	}

	/** A problem that no row or exercise on the page is there to show. */
	get problem(): string | null {
		const isShownBelow = this.exercises.some(
			({ startingWeight, rows }) =>
				startingWeight?.problem || rows.some((row) => row.problem !== null)
		);
		return isShownBelow ? null : this.#open.problem;
	}

	get untickedCount(): number {
		return this.exercises.flatMap(({ rows }) => rows).filter(({ isDone }) => !isDone).length;
	}

	/** Ticked warm-ups count. */
	get doneSetCount(): number {
		return this.#setCount - this.untickedCount;
	}

	/** Such as "8:46", or "1:02:03" from an hour on. */
	get timeSoFar(): string {
		const milliseconds = this.#clock - this.#open.startedAt;
		// A start can be ahead of this device's clock, after workouts were deleted elsewhere.
		const seconds = Math.max(Math.floor(milliseconds / 1000), 0);
		if (seconds < 3600) return formatCountdown(seconds);
		const pastTheHour = formatCountdown(seconds % 3600).padStart(5, '0');
		return `${Math.floor(seconds / 3600)}:${pastTheHour}`;
	}

	/** Warm-ups count, as they do in the question that Finish asks. */
	get progress(): string {
		if (this.#setCount === 0) return 'No sets yet';
		const count = this.untickedCount;
		if (count === 0) return 'All sets done';
		return count === 1 ? '1 set to go' : `${count} sets to go`;
	}

	get isEverySetDone(): boolean {
		return this.#setCount > 0 && this.untickedCount === 0;
	}

	get #setCount(): number {
		return this.exercises.flatMap(({ rows }) => rows).length;
	}

	/** Resolves once what has been done so far is on the device. See `WorkoutStorage`. */
	savedOrWaitingForServer(): Promise<void> {
		return this.#open.savedOrWaitingForServer();
	}

	refresh() {
		this.readClock();
		this.#open.refresh();
	}

	// The clock and the rest timer.

	/** Call it often, and when the app comes back to the front. */
	readClock() {
		this.#clock = Date.now();
	}

	get #restSecondsLeft(): number | null {
		const { rest } = this.#open;
		return rest && secondsLeft(rest.startedAt, rest.lengthSeconds, this.#clock);
	}

	/** Such as "1:29". Null when no rest is running. */
	get restTimeLeft(): string | null {
		const left = this.#restSecondsLeft;
		return left ? formatCountdown(left) : null;
	}

	/** Whether a rest has ended and hasn't been dismissed. */
	get isRestOver(): boolean {
		return this.#restSecondsLeft === 0;
	}

	get restControl(): RestControl {
		if (this.isRestOver) return { state: 'over', time: null };
		const { restTimeLeft } = this;
		if (restTimeLeft) return { state: 'resting', time: restTimeLeft };
		return { state: 'idle', time: formatCountdown(this.#open.restByHandSeconds) };
	}

	/** Starts a rest if none is running or over, and otherwise skips or dismisses it. */
	pressRestControl() {
		if (this.restControl.state === 'idle') this.startRest();
		else this.endRest();
	}

	startRest() {
		this.readClock();
		this.#open.startRest();
	}

	shortenRest() {
		this.readClock();
		this.#open.changeRestLength(-REST_STEP_SECONDS);
	}

	/** Call it if a button that changes the rest's length has the focus when it goes. */
	moveFocusToRestControl() {
		this.#focus(FOCUS.restControl);
	}

	lengthenRest() {
		this.readClock();
		this.#open.changeRestLength(REST_STEP_SECONDS);
	}

	/** Skips the rest, or dismisses one that's over. */
	endRest() {
		this.#open.endRest();
	}

	typeWeight(setId: string, text: string) {
		this.#type(setId, 'weight', text);
	}

	typeReps(setId: string, text: string) {
		this.#type(setId, 'fullReps', text);
	}

	/** For a stepper, which gives a number and not text. Null is a blank. */
	setWeight(setId: string, weight: number | null) {
		this.#enter(setId, 'weight', weight);
	}

	setReps(setId: string, reps: number | null) {
		this.#enter(setId, 'fullReps', reps);
	}

	useLastResult(setId: string) {
		this.#problemAt = setId;
		this.#open.useLastResult(setId);
	}

	/** Ticks a set, or takes its tick back. */
	toggleDone(setId: string) {
		this.readClock();
		this.#problemAt = setId;
		if (this.#findRow(setId)?.row.isDone) this.#open.undo(setId);
		else this.#open.markDone(setId);
	}

	/** Ticks the current set, which makes the one after it current. */
	tickCurrentSet() {
		if (this.currentSet) this.toggleDone(this.currentSet.id);
	}

	/** Call it if what has the focus in the pane beside the list is about to go. */
	moveFocusToCurrentSetHeading() {
		this.#focus(FOCUS.currentSetHeading);
	}

	get canUndoLastSet(): boolean {
		return this.#open.lastDoneSetId !== null;
	}

	/** Takes back the most recent tick, in whichever exercise it is. */
	undoLastSet() {
		const setId = this.#open.lastDoneSetId;
		if (setId === null) return;
		this.readClock();
		this.#problemAt = setId;
		this.#open.undo(setId);
	}

	typeStartingWeight(key: string, text: string) {
		this.#problemAt = key;
		this.#open.typeStartingWeight(key, text);
	}

	giveStartingWeight(key: string) {
		this.#problemAt = key;
		if (!this.#open.giveStartingWeight(key)) return;
		const first = this.#findBlock(key)?.rows.find(({ isDone }) => !isDone);
		this.#focus(first ? FOCUS.weight(first.id) : FOCUS.addSet(key));
	}

	addSet(key: string) {
		this.#problemAt = key;
		this.#open.addSet(key);
	}

	// The panels.

	/** The set that the panel is about. */
	get panelRow(): SetRow | undefined {
		return 'setId' in this.panel ? this.#findRow(this.panel.setId)?.row : undefined;
	}

	/** The exercise that the panel is about. */
	get panelBlock(): ExerciseBlock | undefined {
		return 'key' in this.panel ? this.#findBlock(this.panel.key) : undefined;
	}

	/** Whether a panel with a coral button of its own is open over the page. */
	get isPanelWithMainButtonOpen(): boolean {
		return this.isPanelOpen && (this.panel.kind === 'numbers' || this.panel.kind === 'finish');
	}

	/** How many of the sets that would be removed are done, and so would leave history. */
	get doneToBeRemoved(): number {
		if (this.panel.kind === 'set') return this.panelRow?.isDone ? 1 : 0;
		return this.panelBlock?.rows.filter(({ isDone }) => isDone).length ?? 0;
	}

	/** All of the person's equipment, with the exercise's own type first. */
	get equipmentChoices(): (Equipment & { isInUse: boolean })[] {
		const open = this.#openExercise(this.panelBlock?.key);
		const type = this.#data.exercises.find(({ id }) => id === open?.exerciseId)?.equipment;
		const { equipment } = this.#data;
		return [
			...equipment.filter((piece) => piece.type === type),
			...equipment.filter((piece) => piece.type !== type)
		].map((piece) => ({ ...piece, isInUse: piece.id === open?.equipmentId }));
	}

	get exercisesToPick(): readonly PickableExercise[] {
		const swapped =
			this.panel.kind === 'swap' ? this.#openExercise(this.panel.key)?.exerciseId : undefined;
		return this.#data.exercises.filter(({ id }) => id !== swapped);
	}

	showPanel(panel: PanelSubject) {
		this.panel = panel;
		this.isConfirmingRemoval = false;
		this.cancelProblem = null;
		this.completeProblem = null;
		this.isPanelOpen = true;
	}

	/** Opens the panel for a set's weight and reps. A done set's tick has to be taken back first. */
	showNumbers(setId: string, field: NumberField) {
		if (this.#findRow(setId)?.row.isDone !== false) return;
		this.showPanel({ kind: 'numbers', setId, field });
	}

	/** Ticks the set that the panel is about. The panel stays open if it can't be saved. */
	saveSetFromPanel() {
		if (this.panel.kind !== 'numbers') return;
		// It may have been ticked in another tab, and a second toggle would take that back.
		if (!this.panelRow?.isDone) this.toggleDone(this.panel.setId);
		if (this.panelRow?.isDone) this.closePanel();
	}

	closePanel() {
		if (!this.isPanelOpen) return;
		this.isPanelOpen = false;
		// The browser can't give the focus back if a change of layout has hidden what had it.
		if (this.panel.kind === 'numbers') this.#focus(FOCUS[this.panel.field](this.panel.setId));
	}

	/** The ways that the exercise the panel is about can move. */
	get panelMoves(): { step: -1 | 1; label: string }[] {
		const index = this.exercises.findIndex(({ key }) => key === this.panelBlock?.key);
		const moves = [
			{ step: -1 as const, label: 'Move up' },
			{ step: 1 as const, label: 'Move down' }
		];
		return index < 0 ? [] : moves.filter(({ step }) => this.exercises[index + step]);
	}

	move(step: -1 | 1) {
		if (this.panel.kind !== 'exercise') return;
		const { key } = this.panel;
		this.#problemAt = null;
		this.#open.moveExercise(key, step);
		this.closePanel();
		this.#focus(FOCUS.options(key));
	}

	chooseType(type: SetType) {
		if (this.panel.kind !== 'set') return;
		this.#problemAt = this.panel.setId;
		this.#open.setType(this.panel.setId, type);
		this.closePanel();
	}

	/** Removes the set or exercise that the panel is about. It asks first if that loses done sets. */
	remove() {
		if (this.doneToBeRemoved > 0 && !this.isConfirmingRemoval) {
			this.isConfirmingRemoval = true;
		} else if (this.panel.kind === 'set') {
			this.#removeSet(this.panel.setId);
		} else if (this.panel.kind === 'exercise') {
			this.#removeExercise(this.panel.key);
		}
	}

	addExercise(exerciseId: string) {
		const isFromPane = this.panel.kind === 'add' && this.panel.fromPane;
		this.#problemAt = null;
		this.#open.addExercise(exerciseId);
		this.closePanel();
		// The button that opened the panel has gone, so the panel can't give it the focus back.
		if (isFromPane && this.currentSet) this.moveFocusToCurrentSetHeading();
	}

	swapExercise(exerciseId: string) {
		if (this.panel.kind !== 'swap') return;
		const position = this.#openExercise(this.panel.key)?.position;
		this.#problemAt = null;
		this.#open.swapExercise(this.panel.key, exerciseId);
		this.closePanel();
		if (position !== undefined) this.#focus(FOCUS.options(exerciseKey(position, exerciseId)));
	}

	useEquipment(equipmentId: string) {
		if (this.panel.kind !== 'equipment') return;
		this.#problemAt = this.panel.key;
		this.#open.useEquipment(this.panel.key, equipmentId);
		this.closePanel();
	}

	/** Asks first if any set isn't ticked. */
	finish() {
		if (this.untickedCount > 0) this.showPanel({ kind: 'finish' });
		else this.#open.finish();
	}

	/** Why `completeSets` can't be used. Null if every unticked set has a weight. */
	get whyCannotComplete(): string | null {
		const lackingWeight = this.#open.exercises.filter(({ sets }) =>
			sets.some(({ isDone, weight }) => !isDone && weight === null)
		);
		return describeMissingWeights(lackingWeight.map(({ name }) => name));
	}

	/** Ticks every set that's left and finishes. The panel stays open, and says why, if it can't. */
	completeSets() {
		if (this.whyCannotComplete) return;
		const failure = this.#open.completeSets();
		if (!failure) {
			this.closePanel();
			return;
		}
		const row = failure.setId === undefined ? undefined : this.#findRow(failure.setId)?.row;
		this.completeProblem = row ? `${row.name}: ${failure.problem}` : failure.problem;
	}

	/** Finishes with only the ticked sets. */
	finishAnyway() {
		this.closePanel();
		this.#open.finish();
	}

	/** The panel that asks stays open, and says why, if the device can't save it. */
	cancelWorkout() {
		this.#problemAt = null;
		if (this.#open.cancel()) this.closePanel();
		else this.cancelProblem = this.#open.problem;
	}

	/** Warm-ups never count. Undefined if no other set of the exercise is done. */
	#bestResult(key: string): string | undefined {
		const done = this.#openExercise(key)!
			.sets.filter(({ isDone, type }) => isDone && type !== 'warmup')
			// A set can't be ticked without a weight and reps.
			.map(({ weightKg, fullReps }) => ({ weightKg: weightKg!, fullReps: fullReps! }));
		const best = findBestSet(done, this.unit);
		return best && describeResult(best.weightKg, best.fullReps, this.unit);
	}

	#removeSet(setId: string) {
		const found = this.#findRow(setId);
		if (!found) return;
		const { block, row } = found;
		const index = block.rows.indexOf(row);
		const neighbour = block.rows[index + 1] ?? block.rows[index - 1];
		this.#problemAt = null;
		this.#open.removeSet(setId);
		this.closePanel();
		this.#focus(neighbour ? FOCUS.badge(neighbour.id) : FOCUS.addSet(block.key));
	}

	#removeExercise(key: string) {
		const index = this.exercises.findIndex((block) => block.key === key);
		this.#problemAt = null;
		this.#open.removeExercise(key);
		this.closePanel();
		const next = this.exercises[index] ?? this.exercises[index - 1];
		this.#focus(next ? FOCUS.options(next.key) : FOCUS.addExercise);
	}

	#focus(target: string) {
		this.focusRequest = { target };
	}

	#type(setId: string, field: 'weight' | 'fullReps', text: string) {
		if (this.#findRow(setId)?.row.isDone !== false) return;
		this.#typed[`${field} ${setId}`] = text;
		this.#problemAt = setId;
		this.#open.enter(setId, { [field]: parseNumber(text) });
	}

	#enter(setId: string, field: 'weight' | 'fullReps', value: number | null) {
		if (this.#findRow(setId)?.row.isDone !== false) return;
		// The row shows this now, and not what was typed into it before.
		delete this.#typed[`${field} ${setId}`];
		this.#problemAt = setId;
		this.#open.enter(setId, { [field]: value });
	}

	/** What was typed, for as long as it still says what the set holds. */
	#fieldText(setId: string, field: 'weight' | 'fullReps', value: number | null): string {
		const typed = this.#typed[`${field} ${setId}`];
		const isStillWhatItSays =
			typed !== undefined && roundedAsShown(parseNumber(typed)) === roundedAsShown(value);
		return isStillWhatItSays ? typed : editable(value);
	}

	#block(
		exercise: OpenExercise,
		name: string,
		supersetLabel: string | null,
		currentSetId: string | null
	): ExerciseBlock {
		const { key, target, equipmentId, repRange } = exercise;
		let workingCount = 0;
		let warmupCount = 0;
		const rows = exercise.sets.map((set) => {
			const isWarmup = set.type === 'warmup';
			const number = isWarmup ? ++warmupCount : ++workingCount;
			const isCurrent = set.id === currentSetId;
			return this.#row(set, name, number, equipmentId, isCurrent);
		});
		const hasSetsLeft = exercise.sets.some(({ isDone }) => !isDone);
		const needsStartingWeight = target === null && hasSetsLeft;
		return {
			key,
			name,
			supersetLabel,
			hasCurrentSet: rows.some(({ isCurrent }) => isCurrent),
			note: exercise.note,
			targetReason: this.#targetReason(exercise),
			flagMessage: exercise.flagMessage,
			equipmentName: exercise.equipmentName ?? 'none',
			rest: sharedRest(exercise.sets),
			load: this.#barbellLoad(exercise),
			startingWeight: needsStartingWeight
				? {
						text: exercise.typedStartingWeight,
						reps: repRange[0],
						problem: this.#problemAt === key ? this.#open.problem : null
					}
				: null,
			rows
		};
	}

	/** The list's small picture, which only barbells have. */
	#barbellLoad({ sets, exerciseId }: OpenExercise): BarbellLoad | null {
		// Warm-ups count, because the bar has to be loaded for them too.
		const set = sets.find(({ isDone }) => !isDone) ?? sets.at(-1);
		const load = set && this.#loadOf(set, exerciseId);
		if (!load?.platesPerSide) return null;
		return { weightKg: load.weightKg, platesPerSide: load.platesPerSide };
	}

	#loadOf(set: OpenSet, exerciseId: string): CurrentLoad | null {
		// The set's own equipment, which a done set keeps when another is picked for the exercise.
		const piece = this.#data.equipment.find(({ id }) => id === set.equipmentId);
		// Bodyweight needs no equipment of the person's own, so the exercise says what it is.
		const equipment =
			piece?.type ?? this.#data.exercises.find(({ id }) => id === exerciseId)?.equipment;
		const { weightKg } = set;
		if (equipment === 'bodyweight') return { equipment, weightKg: weightKg ?? 0 };
		if (!piece || weightKg === null || weightKg < 0 || weightKg > MAX_WEIGHT_KG) return null;

		if (piece.type !== 'barbell') {
			return { equipment: piece.type, weightKg, weightsKg: weightsOf(piece) };
		}
		const barKg = piece.barKg ?? DEFAULT_BAR_KG;
		const plates = platesPerSide({ weightKg, barKg, platesKg: this.#data.platesKg });
		return { equipment: piece.type, weightKg, platesPerSide: plates };
	}

	#targetReason({ target, sets }: OpenExercise): string {
		if (!target) return 'No target yet';
		const aim = `Aim for ${this.#describe(target)}.`;
		const lastResult = sets.find(({ type }) => type !== 'warmup')?.lastResult;
		return lastResult ? `${aim} You got ${this.#describe(lastResult)} last time.` : aim;
	}

	#row(
		set: OpenSet,
		exerciseName: string,
		number: number,
		equipmentId: string,
		isCurrent: boolean
	): SetRow {
		const { id, type, isDone, lastResult, weight, fullReps } = set;
		const isWarmup = type === 'warmup';
		const problem = this.#problemAt === id ? this.#open.problem : null;
		return {
			id,
			name: `${exerciseName}, ${isWarmup ? 'warm-up' : 'set'} ${number}`,
			badge: isWarmup ? 'W' : type === 'toFailure' ? 'F' : `${number}`,
			type,
			typeName: SET_TYPES.find((option) => option.type === type)!.name,
			isDone,
			isCurrent,
			weight: this.#fieldText(id, 'weight', weight),
			reps: this.#fieldText(id, 'fullReps', fullReps),
			weightStepper: {
				value: weight,
				nextDown: set.nextWeightDown,
				nextUp: set.nextWeightUp
			},
			repsStepper: {
				value: fullReps,
				nextDown: fullReps ? fullReps - 1 : null,
				nextUp: (fullReps ?? 0) + 1
			},
			lastResult: lastResult && this.#describe(lastResult),
			// The weight is already converted and rounded.
			lastResultWithoutUnit: lastResult && `${lastResult.weight} × ${lastResult.reps}`,
			otherEquipment:
				set.equipmentId === equipmentId
					? null
					: (this.#data.equipment.find((piece) => piece.id === set.equipmentId)?.name ??
						'other equipment'),
			problem,
			isWeightInvalid:
				problem !== null && (weight === null || weight > fieldNumber(MAX_WEIGHT_KG, this.unit)),
			isRepsInvalid:
				problem !== null && (fullReps === null || fullReps < 0 || !Number.isInteger(fullReps))
		};
	}

	#describe({ weight, reps }: { weight: number; reps: number }): string {
		return `${formatConverted(weight, this.#data.weightUnit)} × ${reps}`;
	}

	#openExercise(key: string | undefined): OpenExercise | undefined {
		return this.#open.exercises.find((exercise) => exercise.key === key);
	}

	#findBlock(key: string): ExerciseBlock | undefined {
		return this.exercises.find((block) => block.key === key);
	}

	#findRow(setId: string): { block: ExerciseBlock; row: SetRow } | undefined {
		for (const block of this.exercises) {
			const row = block.rows.find(({ id }) => id === setId);
			if (row) return { block, row };
		}
		return undefined;
	}
}
