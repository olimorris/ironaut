// The IDs of imported workouts and sets. A later import finds what an earlier one added by them, so
// these texts never change (docs/adr/T103).

import type { StrongWorkout } from '../../strong/index.ts';
import { uuidFrom } from '../history/id-from-text.ts';

const textFor = ({ startedAt, name }: StrongWorkout) => `strong_import ${startedAt} ${name}`;

export const sessionIdFor = (workout: StrongWorkout) => uuidFrom(textFor(workout));

/** `index` counts from 0 through all the workout's sets, including any that are left out. */
export const setIdFor = (workout: StrongWorkout, index: number) =>
	uuidFrom(`${textFor(workout)} set ${index}`);
