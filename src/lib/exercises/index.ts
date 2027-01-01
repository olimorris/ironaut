// The built-in exercise library. It runs in the browser and on the server, so it imports nothing
// from Node, Svelte or the database.

import type { Exercise } from './exercise';
import { exercises } from './library';

export { EQUIPMENT_TYPES, MUSCLES } from './exercise';
export type { EquipmentType, Exercise, Muscle } from './exercise';
export { matchesQuery, searchExercises } from './search';
export { exercises };

export const exerciseIds: ReadonlySet<string> = new Set(exercises.map((exercise) => exercise.id));

export function findExercise(id: string): Exercise | undefined {
	return exercises.find((exercise) => exercise.id === id);
}
