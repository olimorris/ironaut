import type { PlatesPerSide } from '#lib/equipment/plates.ts';
import type { EquipmentType } from '#lib/exercises/index.ts';
import type { WorkoutComponent } from '#lib/setup/schema.ts';
import type { WarmupSet } from '#lib/warmups/index.ts';

export type ComponentName = WorkoutComponent['component'];

/** One entry in a setup's `screens.workout`, such as `{ component: 'target', size: 'large' }`. */
export type ComponentEntry<Name extends ComponentName = ComponentName> = Extract<
	WorkoutComponent,
	{ component: Name }
>;

export type TimerKind = NonNullable<ComponentEntry<'timer'>['kind']>;

/** One set from an earlier session. Its weight is in the same unit as the rest of the values. */
export interface PreviousSet {
	weight: number;
	reps: number;
	partials?: number;
	restPauseReps?: number;
}

export interface PreviousSession {
	/** The day it was done, such as '2026-12-28'. */
	date: string;
	sets: readonly PreviousSet[];
}

/** What the load picture draws: `values.weight` on the equipment in use. */
export interface Load {
	/** `values.weight` in kg, which the picture is drawn and captioned from. */
	weightKg: number;
	equipment: EquipmentType;
	/** For a barbell, worked out from the person's own bar and plates. */
	platesPerSide?: PlatesPerSide;
	/** For a machine or cable, every weight it can be set to, lightest first. */
	weightsKg?: readonly number[];
}

/** Everything the components show. Weights are in `unit`, and nothing here converts them. */
export interface WorkoutValues {
	exercise: string;
	unit: 'kg' | 'lb';
	/** The weight to beat. Null when there's no history to set one from. */
	targetWeight: number | null;
	/** The full reps to aim for. Null when there's no aim. */
	aimReps: number | null;
	/** The weight that will be logged. Null when there's none yet, or what's typed isn't a weight. */
	weight: number | null;
	/** Null when there's no picture or caption to draw. */
	load: Load | null;
	/** Where the minus button goes. Null when there's nothing lighter. */
	nextWeightDown: number | null;
	/** Where the plus button goes, which with no weight yet is the first weight to offer. */
	nextWeightUp: number | null;
	/** Full reps. Like the two counts below, null while what's typed isn't a whole number. */
	reps: number | null;
	partials: number | null;
	restPauseReps: number | null;
	/** Earlier sessions of this exercise on this equipment, newest first. */
	previousSessions: readonly PreviousSession[];
	/** The warm-up sets in the order they're done, as `workOutWarmupSets` returns them. */
	warmupSets: readonly WarmupSet[];
	/** A `voice` message with its placeholders filled in. Null when there's nothing to say. */
	cueMessage: string | null;
	/** The name of the exercise after this one. Null when this is the last. */
	nextExercise: string | null;
	/**
	 * When the last set of this workout was saved, in milliseconds as from `Date.now()`. Timers that
	 * start automatically count from here. Null before the first set.
	 */
	lastSetSavedAt: number | null;
	/** When Start was last pressed on each kind of timer, as reported by `onTimerStart`. */
	timerStartPressedAt: Readonly<Partial<Record<TimerKind, number>>>;
}

/** How the components report what the person does. The caller keeps the values. */
export interface WorkoutChanges {
	onWeightChange: (weight: number | null) => void;
	onRepsChange: (reps: number | null) => void;
	onPartialsChange: (partials: number | null) => void;
	onRestPauseRepsChange: (restPauseReps: number | null) => void;
	/** Start was pressed. Keep the time in `values.timerStartPressedAt`. */
	onTimerStart: (kind: TimerKind, pressedAt: number) => void;
	/** The person wants to save the set. Nothing has been saved yet. */
	onDone: () => void;
}

/** What the renderer passes to every component. */
export interface WorkoutComponentProps<Name extends ComponentName = ComponentName> {
	/** The component's entry in the setup. An omitted option is undefined. */
	options: ComponentEntry<Name>;
	values: WorkoutValues;
	changes: WorkoutChanges;
	/** True when the screen has no weight stepper, so the target is how to change the weight. */
	targetEditsWeight: boolean;
}
