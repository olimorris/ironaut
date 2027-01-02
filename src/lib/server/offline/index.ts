import type { OfflineDownload } from '../../offline/download.ts';
import type { Db } from '../db/index.ts';
import { listEquipment } from '../equipment/index.ts';
import { readPlates } from '../equipment/plates.ts';
import { listUserExercises } from '../exercises/index.ts';
import { workoutsClearedAt } from '../history/cleared-at.ts';
import { readHistory } from '../history/index.ts';
import { currentRevision } from '../setups/index.ts';
import { weightUnit } from '../weight/unit.ts';
import { neededHistory } from './needed-history.ts';

/**
 * Everything a device needs to do the person's workouts without a connection. It's read without
 * waiting in between, so the setup and the exercises it's checked against always match.
 */
export function readOfflineDownload(db: Db, userId: number): OfflineDownload {
	const { revision, setup } = currentRevision(db, userId);
	const history = readHistory(db, userId, { from: '0000-01-01', to: '9999-12-31' });
	return {
		accountId: userId,
		currentSetup: { revision, setup },
		exercises: listUserExercises(db, userId),
		equipment: listEquipment(db, userId),
		platesKg: readPlates(db, userId),
		weightUnit: weightUnit(db, userId),
		history: neededHistory(history, rotationLength(setup)),
		workoutsClearedAt: workoutsClearedAt(db, userId)?.toISOString() ?? null
	};
}

/** The device checks the setup, so it can be broken here. */
function rotationLength(setup: unknown): number {
	const { programme } = (setup ?? {}) as { programme?: { rotation?: unknown } };
	return Array.isArray(programme?.rotation) ? programme.rotation.length : 0;
}
