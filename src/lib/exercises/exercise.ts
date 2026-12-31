export const EQUIPMENT_TYPES = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight'] as const;

export type EquipmentType = (typeof EQUIPMENT_TYPES)[number];

export const MUSCLES = [
	'chest',
	'front-delts',
	'side-delts',
	'rear-delts',
	'triceps',
	'biceps',
	'forearms',
	'lats',
	'upper-back',
	'traps',
	'lower-back',
	'abs',
	'obliques',
	'glutes',
	'quads',
	'hamstrings',
	'adductors',
	'abductors',
	'calves'
] as const;

export type Muscle = (typeof MUSCLES)[number];

export interface Exercise {
	/** Saved in setups and history, so it never changes and is never reused. */
	readonly id: string;
	readonly name: string;
	readonly equipment: EquipmentType;
	readonly mainMuscles: readonly Muscle[];
	readonly secondaryMuscles: readonly Muscle[];
}
