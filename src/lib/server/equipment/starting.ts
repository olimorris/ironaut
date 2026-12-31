import type { NewEquipment } from '../../equipment/index.ts';
import type { EquipmentType } from '../../exercises/index.ts';

/** What everyone has until they change it. A new type in the library won't compile without one. */
export const STARTING_EQUIPMENT: Record<EquipmentType, Omit<NewEquipment, 'type'>> = {
	barbell: { name: 'Barbell', weights: { lowestKg: 20, highestKg: 300, stepKg: 2.5 } },
	dumbbell: { name: 'Dumbbells', weights: { lowestKg: 2.5, highestKg: 60, stepKg: 2.5 } },
	machine: { name: 'Machine', weights: { lowestKg: 5, highestKg: 200, stepKg: 5 } },
	cable: { name: 'Cable machine', weights: { lowestKg: 2.5, highestKg: 100, stepKg: 2.5 } },
	// The weight is what's added to the body, so it starts at nothing.
	bodyweight: { name: 'Bodyweight', weights: { lowestKg: 0, highestKg: 100, stepKg: 2.5 } }
};
