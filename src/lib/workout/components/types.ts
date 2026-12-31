import type { WorkoutComponent } from '#lib/setup/schema.ts';

export type ComponentName = WorkoutComponent['component'];

/** One entry in a setup's `screens.workout`, such as `{ component: 'target', size: 'large' }`. */
export type ComponentEntry<Name extends ComponentName = ComponentName> = Extract<
	WorkoutComponent,
	{ component: Name }
>;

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
	/** Where the minus button goes. Null when there's nothing lighter. */
	nextWeightDown: number | null;
	/** Where the plus button goes, which with no weight yet is the first weight to offer. */
	nextWeightUp: number | null;
	/** Full reps. Like the two counts below, null while what's typed isn't a whole number. */
	reps: number | null;
	partials: number | null;
	restPauseReps: number | null;
}

/** How the components report what the person does. The caller keeps the values. */
export interface WorkoutChanges {
	onWeightChange: (weight: number | null) => void;
	onRepsChange: (reps: number | null) => void;
	onPartialsChange: (partials: number | null) => void;
	onRestPauseRepsChange: (restPauseReps: number | null) => void;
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
