// What people's equipment can load. It runs in the browser and on the server, so it imports nothing
// from Node, Svelte or the database.

import type { EquipmentType } from '../exercises';
import type { Weights } from './weights';

export { DEFAULT_BAR_KG, DEFAULT_PLATES_KG } from './defaults';
export { nextWeightUp } from '../rules/available-weights';
export {
	barProblem,
	MAX_NAME_LENGTH,
	MAX_WEIGHT_KG,
	readEquipmentChange,
	readNewEquipment,
	type EquipmentChange,
	type InputProblem,
	type NewEquipment
} from './input';
export { platesPerSide, sortPlates, type PlatesPerSide } from './plates';
export { MAX_WEIGHT_COUNT, nextWeightDown, weightsOf, type Weights } from './weights';

/** A piece of one person's equipment, as the API sends it. */
export interface Equipment {
	id: string;
	name: string;
	type: EquipmentType;
	weights: Weights;
	/** What the bar weighs on its own. Only barbells have it. */
	barKg?: number;
}
