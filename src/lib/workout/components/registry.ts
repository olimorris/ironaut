import type { Component } from 'svelte';
import Cue from './Cue.svelte';
import DoneButton from './DoneButton.svelte';
import ExtraReps from './ExtraReps.svelte';
import LastTime from './LastTime.svelte';
import RepStepper from './RepStepper.svelte';
import Target from './Target.svelte';
import Timer from './Timer.svelte';
import type { ComponentName, WorkoutComponentProps } from './types.ts';
import UpNext from './UpNext.svelte';
import WarmupList from './WarmupList.svelte';
import WeightStepper from './WeightStepper.svelte';

/**
 * The components that can be drawn. To add one, add it here. The renderer applies `size`, `colour`,
 * `position` and `shown`, and skips any component that isn't listed.
 */
export const drawableComponents: {
	[Name in ComponentName]?: Component<WorkoutComponentProps<Name>>;
} = {
	target: Target,
	'last-time': LastTime,
	'warmup-list': WarmupList,
	timer: Timer,
	cue: Cue,
	'up-next': UpNext,
	'weight-stepper': WeightStepper,
	'rep-stepper': RepStepper,
	'extra-reps': ExtraReps,
	'done-button': DoneButton
};
