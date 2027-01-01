import type { Db } from '../db/index.ts';
import { countEquipment } from '../equipment/index.ts';
import { countCustomExercises } from '../exercises/index.ts';
import { countHistory } from '../history/count.ts';
import { countRevisions } from '../setups/index.ts';

export interface TrainingDataCounts {
	/** Those that History shows, so at least one set is left in each. */
	workouts: number;
	/** Without removed ones. */
	sets: number;
	setupRevisions: number;
	/** Without removed pieces. */
	equipment: number;
	/** Those the person added, hidden ones too. */
	addedExercises: number;
}

/** How much training data a person has, to show before they delete it. Writes nothing. */
export const countTrainingData = (db: Db, userId: number): TrainingDataCounts => ({
	...countHistory(db, userId),
	setupRevisions: countRevisions(db, userId),
	equipment: countEquipment(db, userId),
	addedExercises: countCustomExercises(db, userId)
});
