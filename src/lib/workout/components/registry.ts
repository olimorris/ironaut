import type { Component } from 'svelte';
import DoneButton from './DoneButton.svelte';
import ExtraReps from './ExtraReps.svelte';
import RepStepper from './RepStepper.svelte';
import Target from './Target.svelte';
import type { ComponentName, WorkoutComponentProps } from './types.ts';
import WeightStepper from './WeightStepper.svelte';

/**
 * The components that can be drawn. To add one, add it here. The renderer applies `size`, `colour`,
 * `position` and `shown`, and skips any component that isn't listed.
 */
export const drawableComponents: {
	[Name in ComponentName]?: Component<WorkoutComponentProps<Name>>;
} = {
	target: Target,
	'weight-stepper': WeightStepper,
	'rep-stepper': RepStepper,
	'extra-reps': ExtraReps,
	'done-button': DoneButton
};
